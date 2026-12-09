import { useState } from 'react';
import { Volume2, X } from 'lucide-react';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Toggle,
} from '../controls.tsx';
import { useStoredSetting } from '../storedSetting.ts';
import './voice.css';

const CHIMES = [
  { id: 'sent', label: 'Task Sent', desc: 'Plays when a task is sent.' },
  { id: 'result', label: 'Result Arrives', desc: 'Plays when a result arrives after silence.' },
  { id: 'decision', label: 'Needs Decision', desc: 'Plays when the agent needs a decision.' },
  { id: 'error', label: 'Error', desc: 'Plays when an error occurs.' },
];

/** Voice settings (screenshot 00_14_11), persisted locally. */
export default function VoiceSection() {
  const [voiceChat, setVoiceChat] = useStoredSetting('voice.enabled', true);
  const [agentVoice, setAgentVoice] = useStoredSetting('voice.agentVoice', 'Ara');
  const [speed, setSpeed] = useStoredSetting('voice.speed', '1x');
  const [language, setLanguage] = useStoredSetting('voice.language', 'Auto-detect');
  const [microphone, setMicrophone] = useStoredSetting('voice.microphone', 'System Default');
  const [keywords, setKeywords] = useStoredSetting('voice.keywords', ['submit'] as string[]);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [chimes, setChimes] = useStoredSetting<Record<string, boolean>>(
    'voice.chimes', Object.fromEntries(CHIMES.map((c) => [c.id, true])),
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
          <SettingText label="Agent Voice" desc="Default voice for voice chats." />
          <SettingsSelect
            label="Agent Voice"
            options={['Ara', 'Eve', 'Leo', 'Mia']}
            value={agentVoice}
            onChange={setAgentVoice}
          />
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
          <span className="cm-keyword-block">
            <SettingText
              label="Submit Keywords"
              desc="Words that send your prompt while you dictate. Voice chats ignore them."
            />
            <span className="cm-keyword-field">
              {keywords.map((word) => (
                <span key={word} className="cm-keyword-chip">
                  {word}
                  <button
                    type="button"
                    className="cm-keyword-remove"
                    aria-label={`Remove keyword ${word}`}
                    onClick={() => setKeywords((prev) => prev.filter((k) => k !== word))}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              ))}
              <input
                className="cm-keyword-input"
                aria-label="Add submit keyword"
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
