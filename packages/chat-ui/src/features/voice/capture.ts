type CaptureOptions = {
  manual?: boolean;
  onSpeech: () => void;
  onRecording: (blob: Blob) => void;
  onError: (message: string) => void;
  onLevel?: (level: number) => void;
};

// One microphone stream per session. Recordings are bounded and silence is never
// sent for transcription. Echo cancellation stays active while the AI speaks.
export class MicrophoneCapture {
  private media?: MediaStream;
  private context?: AudioContext;
  private recorder?: MediaRecorder;
  private timer?: ReturnType<typeof setInterval>;
  private closed = false;
  private muted = false;
  private generation = 0;
  private speaking = false;
  constructor(private options: CaptureOptions) {}
  async start() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      throw new Error('Voice needs microphone access in a supported browser over HTTPS.');
    const media = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (this.closed) {
      media.getTracks().forEach((track) => track.stop());
      return;
    }
    this.media = media;
    this.context = new AudioContext();
    void this.context.resume().catch(() => {});
    this.begin();
    if (this.closed)
      throw new Error('Microphone recording could not start. Try a supported browser.');
  }
  assistantSpeaking(value: boolean) {
    this.speaking = value;
  }
  setMuted(value: boolean) {
    this.muted = value;
    ++this.generation;
    this.media?.getTracks().forEach((track) => {
      track.enabled = !value;
    });
    if (this.recorder?.state === 'recording') this.recorder.stop();
    else if (!value && !this.closed) this.begin();
  }
  finish() {
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }
  private begin() {
    if (this.closed || this.muted || !this.media || !this.context) return;
    if (this.timer) clearInterval(this.timer);
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((value) =>
      MediaRecorder.isTypeSupported(value),
    );
    if (!type) {
      this.options.onError('This browser cannot record a supported audio format.');
      this.close();
      return;
    }
    const recorder = new MediaRecorder(this.media, { mimeType: type, audioBitsPerSecond: 64000 });
    this.recorder = recorder;
    const analyser = this.context.createAnalyser();
    analyser.fftSize = 512;
    const source = this.context.createMediaStreamSource(this.media);
    source.connect(analyser);
    const wave = new Uint8Array(analyser.fftSize);
    const chunks: Blob[] = [];
    const epoch = this.generation;
    const started = Date.now();
    let lastSpeech = started,
      speechTime = 0,
      heard = false,
      size = 0;
    recorder.ondataavailable = (event) => {
      if (event.data.size) {
        chunks.push(event.data);
        size += event.data.size;
        if (size > 7 * 1024 * 1024 && recorder.state === 'recording') recorder.stop();
      }
    };
    recorder.onerror = () => {
      this.options.onError('Microphone recording failed. Try reconnecting.');
      this.close();
    };
    recorder.onstop = () => {
      source.disconnect();
      analyser.disconnect();
      clearInterval(timer);
      if (this.closed) return;
      if (
        epoch === this.generation &&
        !this.muted &&
        (this.options.manual || (heard && speechTime >= 240)) &&
        size > 0
      )
        this.options.onRecording(new Blob(chunks, { type }));
      if (!this.options.manual && this.recorder === recorder && !this.muted) this.begin();
    };
    recorder.start(200);
    const timer = setInterval(() => {
      if (this.closed || this.muted || recorder.state !== 'recording') return;
      analyser.getByteTimeDomainData(wave);
      let sum = 0;
      for (const value of wave) sum += ((value - 128) / 128) ** 2;
      const level = Math.sqrt(sum / wave.length);
      this.options.onLevel?.(Math.min(1, level * 8));
      if (level > (this.speaking ? 0.04 : 0.022)) {
        speechTime += 80;
        lastSpeech = Date.now();
        if (!heard && speechTime >= 160) {
          heard = true;
          this.options.onSpeech();
        }
      }
      const elapsed = Date.now() - started;
      if (
        elapsed >= 90000 ||
        (!this.options.manual &&
          ((heard && Date.now() - lastSpeech >= 1100) || (!heard && elapsed >= 20000)))
      )
        recorder.stop();
    }, 80);
    this.timer = timer;
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    ++this.generation;
    if (this.timer) clearInterval(this.timer);
    if (this.recorder?.state === 'recording') this.recorder.stop();
    this.media?.getTracks().forEach((track) => track.stop());
    void this.context?.close().catch(() => {});
  }
}
