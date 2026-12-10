import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { attachmentPolicy, isImageFile, MAX_FILE_BYTES } from './attachmentPolicy';
import type { Attachment } from '../../../shared/types';
import { uploadFile } from '../../../shared/lib/media';
import { api, post } from '../../../shared/lib/api';
export type UploadTask = {
  id: string;
  file: File;
  status: 'queued' | 'uploading' | 'transcribing' | 'failed' | 'cancelled';
  error?: string;
  attachment?: Attachment;
  inFlight?: boolean;
  work?: boolean;
};
export type AttachmentPreview = { key: string; file: File };
type Options = {
  files: Attachment[];
  setFiles: Dispatch<SetStateAction<Attachment[]>>;
  setDraft: Dispatch<SetStateAction<string>>;
  busy: boolean;
  work: boolean;
  canUpload: boolean;
  canPDF: boolean;
  canNativeAudio: boolean;
  canVideo: boolean;
  canVision: boolean;
  maxImages: number;
  canTranscribe: boolean;
  onLogin: () => void;
  onError: (message: string) => void;
};
const supported =
  /\.(png|jpe?g|webp|pdf|docx|xlsx|pptx|zip|mp4|wav|mp3|m4a|ogg|webm|flac|aac|txt|md|csv|json|js|jsx|ts|tsx|py|go|html|css|sql|yaml|yml|xml|log|rs|java|c|cpp|sh)$/i;
const audioExtension = /\.(wav|mp3|m4a|ogg|webm|flac|aac)$/i;
export function useAttachments(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const picker = useRef<HTMLInputElement>(null),
    controller = useRef<AbortController | null>(null);
  const running = useRef(false),
    alive = useRef(true),
    queue = useRef<UploadTask[]>([]);
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [previews, setPreviews] = useState<Record<string, AttachmentPreview>>({});
  const sync = () => {
    if (alive.current) setTasks(queue.current.map((task) => ({ ...task })));
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  useEffect(() => {
    const kept = new Set(options.files.map((file) => file.id));
    setPreviews((current) => {
      if (Object.keys(current).every((id) => kept.has(id))) return current;
      return Object.fromEntries(Object.entries(current).filter(([id]) => kept.has(id)));
    });
  }, [options.files]);
  async function drain() {
    if (running.current || !alive.current) return;
    running.current = true;
    try {
      // The API deliberately serializes uploads per account to protect quotas.
      while (alive.current) {
        const task = queue.current.find((entry) => entry.status === 'queued');
        if (!task) break;
        const abort = new AbortController();
        controller.current = abort;
        task.inFlight = true;
        task.status = 'uploading';
        task.error = '';
        sync();
        try {
          const attachment = task.attachment || (await uploadFile(task.file, abort.signal, undefined, task.work));
          task.attachment = attachment;
          if (attachment.mime?.startsWith('audio/') && !latest.current.canNativeAudio) {
            task.status = 'transcribing';
            sync();
            const transcript = await api<{ text: string }>('/audio/transcribe', {
              ...post({ fileId: attachment.id }),
              signal: abort.signal,
            });
            if (alive.current && !abort.signal.aborted)
              latest.current.setDraft((value) =>
                [value, transcript.text].filter(Boolean).join('\n\n'),
              );
          }
          if (!alive.current || abort.signal.aborted) continue;
          if (attachment.id && isImageFile(task.file)) {
            const id = attachment.id;
            setPreviews((current) => ({ ...current, [id]: { key: task.id, file: task.file } }));
          }
          latest.current.setFiles((value) => [...value, attachment]);
          queue.current = queue.current.filter((entry) => entry !== task);
        } catch (error) {
          if ((error as Error).name === 'AbortError') task.status = 'cancelled';
          else {
            task.status = 'failed';
            task.error = (error as Error).message;
          }
        } finally {
          task.inFlight = false;
          controller.current = null;
          sync();
        }
      }
    } finally {
      running.current = false;
      sync();
    }
  }
  async function attach(list: FileList | File[] | null) {
    if (!list?.length || latest.current.busy) return;
    if (!latest.current.canUpload) {
      latest.current.onLogin();
      return;
    }
    queue.current = queue.current.filter((task) => task.status !== 'cancelled' || task.inFlight);
    const selected = Array.from(list),
      current = latest.current;
    const reserved = queue.current.filter((task) => task.status !== 'cancelled');
    const policy = attachmentPolicy();
    const images =
      current.files.filter((f) => f.mime?.startsWith('image/')).length +
      reserved.filter((t) => isImageFile(t.file)).length +
      selected.filter(isImageFile).length;
    if (images > current.maxImages) {
      current.onError(
        `This model accepts up to ${current.maxImages} images. Remove images or choose another model.`,
      );
      return;
    }
    if (current.files.length + reserved.length + selected.length > policy.maxFiles) {
      current.onError(`Attach up to ${policy.maxFiles} files. Remove or cancel a file first.`);
      return;
    }
    if (
      selected.reduce((size, file) => size + file.size, 0) +
        reserved.reduce((size, task) => size + task.file.size, 0) +
        current.files.reduce((size, file) => size + (file.size || 0), 0) >
      attachmentPolicy().maxBytes
    ) {
      current.onError(`Keep combined attachments under ${policy.maxBytes / 1024 / 1024} MB.`);
      return;
    }
    for (const file of selected) {
      const video = /\.mp4$/i.test(file.name) && !file.type.startsWith('audio/');
      const audio = audioExtension.test(file.name) ||
        (/\.mp4$/i.test(file.name) && file.type.startsWith('audio/'));
      const error =
        file.size > MAX_FILE_BYTES
          ? `${file.name} is too large. Use a file under 8 MB.`
          : !supported.test(file.name)
            ? `Unsupported file: ${file.name}. Choose an image, PDF, Office document, audio, MP4 video, or text/code file.`
            : /\.(png|jpe?g|webp)$/i.test(file.name) && !current.canVision
              ? 'Choose an image-capable model before attaching an image.'
              : /\.pdf$/i.test(file.name) && !current.canPDF
                ? 'Choose a PDF-capable model before attaching a PDF.'
                : video && !current.canVideo
                  ? 'Choose a model that accepts video before attaching this MP4.'
                  : audio && !current.canNativeAudio && !current.canTranscribe
                    ? 'Choose a model that accepts audio, or attach a transcript.'
                    : '';
      if (error) {
        current.onError(error);
        continue;
      }
      queue.current.push({ id: crypto.randomUUID(), file, status: 'queued', work: current.work });
    }
    if (picker.current) picker.current.value = '';
    sync();
    void drain();
  }
  function cancel(id: string) {
    const task = queue.current.find((entry) => entry.id === id);
    if (!task) return;
    if (task.status === 'uploading' || task.status === 'transcribing') controller.current?.abort();
    task.status = 'cancelled';
    sync();
  }
  function dismiss(id: string) {
    cancel(id);
    queue.current = queue.current.filter((task) => task.id !== id);
    sync();
  }
  function retryUpload(id: string) {
    const task = queue.current.find((entry) => entry.id === id);
    if (
      !task ||
      task.inFlight ||
      !['failed', 'cancelled'].includes(task.status) ||
      latest.current.busy
    )
      return;
    const reserved = queue.current.filter(
      (entry) => entry !== task && entry.status !== 'cancelled',
    );
    if (
      latest.current.files.length + reserved.length >= attachmentPolicy().maxFiles ||
      latest.current.files.reduce((size, file) => size + (file.size || 0), 0) +
        reserved.reduce((size, entry) => size + entry.file.size, 0) +
        task.file.size >
        attachmentPolicy().maxBytes
    ) {
      latest.current.onError('Remove another attachment before retrying this file.');
      return;
    }
    if (
      isImageFile(task.file) &&
      (!latest.current.canVision ||
        latest.current.files.filter((f) => f.mime?.startsWith('image/')).length +
          reserved.filter((t) => isImageFile(t.file)).length >=
          latest.current.maxImages)
    ) {
      latest.current.onError('Choose a model with room for this image before retrying.');
      return;
    }
    task.status = 'queued';
    sync();
    void drain();
  }
  return {
    picker,
    tasks,
    previews,
    reading: tasks.some((task) => ['queued', 'uploading', 'transcribing'].includes(task.status)),
    attach,
    dismiss,
    retryUpload,
  };
}
