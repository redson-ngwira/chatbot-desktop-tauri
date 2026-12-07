import { useState } from 'react';
import { Volume2, X } from 'lucide-react';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Toggle,
} from '../controls.tsx';

const CHIMES = [
  { id: 'sent', label: 'Task Sent', desc: 'Plays when a task is sent.' },
  { id: 'result', label: 'Result Arrives', desc: 'Plays when a result arrives after silence.' },
  { id: 'decision', label: 'Needs Decision', desc: 'Plays when the agent needs a decision.' },
  { id: 'error', label: 'Error', desc: 'Plays when an error occurs.' },
];

/** Voice settings (screenshot 00_14_11), local preview state. */
export default function VoiceSection() {
  const [voiceChat, setVoiceChat] = useState(true);
  const [agentVoice, setAgentVoice] = useState('Ara');
  const [speed, setSpeed] = useState('1x');
  const [language, setLanguage] = useState('Auto-detect');
  const [microphone, setMicrophone] = useState('System Default');
  const [keywords, setKeywords] = useState<string[]>(['submit']);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [chimes, setChimes] = useState<Record<string, boolean>>(
    () => Object.fromEntries(CHIMES.map((c) => [c.id, true])),
  );

  const addKeyword = () => {
    const word = keywordDraft.trim();
    if (word === '') return;
    setKeywords((prev) => (prev.includes(word) ? prev : [...prev, word]));
    setKeywordDraft('');
  };

  return (
    <>
      <GroupCard>
        <SettingRow>
          <SettingText
            label="Voice chat"
            desc="Talk with your agents out loud. Turn this off to hide voice chat everywhere you use Redchats."
          />
          <Toggle label="Voice chat" checked={voiceChat} onChange={setVoiceChat} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Agent Voice" desc="Default voice for voice chats. Changing the voice plays a short sample." />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <SettingsSelect
              label="Agent Voice"
              options={['Ara', 'Eve', 'Leo', 'Mia']}
              value={agentVoice}
              onChange={setAgentVoice}
            />
            <button
              type="button"
              className="cm-set-step-btn"
              aria-label="Play voice sample (not available in this preview)"
              aria-disabled="true"
              title="Voice samples aren't available in this preview"
              onClick={(event) => event.preventDefault()}
            >
              <Volume2 size={14} aria-hidden="true" />
            </button>
          </span>
        </SettingRow>
        <SettingRow>
          <SettingText label="Speed" desc="How quickly the voice speaks in voice chats." />
          <SettingsSelect
            label="Speed"
            options={['0.5x', '0.75x', '1x', '1.25x', '1.5x', '2x']}
            value={speed}
            onChange={setSpeed}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="Language" desc="Language used in voice chats." />
          <SettingsSelect
            label="Language"
            options={['Auto-detect', 'English', 'Deutsch', 'Français', 'Español']}
            value={language}
            onChange={setLanguage}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="Microphone" desc="Microphone used in voice chats." />
          <SettingsSelect
            label="Microphone"
            options={['System Default']}
            value={microphone}
            onChange={setMicrophone}
          />
        </SettingRow>
        <SettingRow>
          <span className="cm-keyword-box">
            <SettingText
              label="Submit Keywords"
              desc="Words that send your prompt while you dictate. Voice chats ignore them."
            />
            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {keywords.map((word) => (
                <span key={word} className="cm-keyword-chip">
                  {word}
                  <button
                    type="button"
                    className="cm-set-step-btn"
                    style={{ width: 20, height: 20 }}
                    aria-label={`Remove keyword ${word}`}
                    onClick={() => setKeywords((prev) => prev.filter((k) => k !== word))}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </span>
            <input
              className="cm-keyword-input"
              aria-label="Add submit keyword"
              placeholder="Add keyword and press Enter"
              value={keywordDraft}
              onChange={(event) => setKeywordDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addKeyword();
                }
              }}
            />
          </span>
        </SettingRow>
      </GroupCard>

      <GroupCard label="Status Chimes">
        {CHIMES.map((chime) => (
          <SettingRow key={chime.id}>
            <SettingText label={chime.label} desc={chime.desc} />
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <Volume2 size={14} aria-hidden="true" style={{ color: 'var(--cm-faint)' }} />
              <Toggle
                label={chime.label}
                checked={Boolean(chimes[chime.id])}
                onChange={(checked) =>
                  setChimes((prev) => ({ ...prev, [chime.id]: checked }))}
              />
            </span>
          </SettingRow>
        ))}
      </GroupCard>
    </>
  );
}
