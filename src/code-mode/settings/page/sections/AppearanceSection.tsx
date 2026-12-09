import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, SliderRow, Stepper, Toggle,
} from '../controls.tsx';
import { useStoredSetting } from '../storedSetting.ts';
import './fontPreview.css';

const FONT_OPTIONS = [
  'AR PL UMing CN',
  'AR PL UMing HK',
  'AR PL UMing TW',
  'AR PL UMing TW MBE',
  'Cousine',
  'DejaVu Sans Mono',
  'Fira Code',
  'Fira Mono',
  'Hack',
  'JetBrains Mono',
  'Liberation Mono',
  'Menlo',
  'Monaco',
  'Noto Sans Mono',
  'Source Code Pro',
];

/** Code Font Family picker (screenshot 00_15_19): searchable font list. */
function FontSelect({
  value, onChange,
}: {
  value: string;
  onChange(font: string): void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const filtered = FONT_OPTIONS.filter(
    (f) => f.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <span className="cm-set-select-wrap">
      {open ? (
        <button
          type="button"
          className="cm-set-menu-backdrop"
          aria-label="Close font menu"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <button
        type="button"
        className="cm-set-select"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Code Font Family"
        onClick={() => setOpen((v) => !v)}
      >
        <span>{value}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open ? (
        <span className="cm-set-menu cm-font-menu" role="listbox" aria-label="Code Font Family">
          <input
            className="cm-font-search"
            aria-label="Search fonts"
            placeholder="Search fonts"
            value={query}
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            type="button"
            role="option"
            aria-selected={value === 'System monospace'}
            className={`cm-set-menu-item${value === 'System monospace' ? ' is-selected' : ''}`}
            onClick={() => { onChange('System monospace'); setOpen(false); }}
          >
            <span>System monospace</span>
            {value === 'System monospace' ? <Check size={13} aria-hidden="true" /> : null}
          </button>
          <span className="cm-font-group-label">Monospace</span>
          {filtered.map((font) => (
            <button
              key={font}
              type="button"
              role="option"
              aria-selected={font === value}
              className={`cm-set-menu-item${font === value ? ' is-selected' : ''}`}
              onClick={() => { onChange(font); setOpen(false); }}
            >
              <span style={{ fontFamily: `'${font}', monospace` }}>{font}</span>
              {font === value ? <Check size={13} aria-hidden="true" /> : null}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

/** Appearance settings (screenshots 00_14_47+), persisted locally. */
export default function AppearanceSection() {
  const [theme, setTheme] = useStoredSetting('appearance.theme', 'System');
  const [density, setDensity] = useStoredSetting('appearance.toolDensity', 0);
  const [chatWidth, setChatWidth] = useStoredSetting('appearance.chatWidth', 780);
  const [wordWrap, setWordWrap] = useStoredSetting('appearance.wordWrap', false);
  const [themedDiff, setThemedDiff] = useStoredSetting('appearance.themedDiff', true);
  const [hue, setHue] = useStoredSetting('appearance.hue', 62);
  const [intensity, setIntensity] = useStoredSetting('appearance.intensity', 0);
  const [reduceTransparency, setReduceTransparency] = useStoredSetting('appearance.reduceTransparency', false);
  const [zoom, setZoom] = useStoredSetting('appearance.zoom', 100);
  const [fontSize, setFontSize] = useStoredSetting('appearance.fontSize', 12);
  const [uiFont, setUiFont] = useStoredSetting('appearance.uiFont', 'System font');
  const [codeFont, setCodeFont] = useStoredSetting('appearance.codeFont', 'System monospace');
  const [followContrast, setFollowContrast] = useStoredSetting('appearance.followContrast', true);
  const [reduceMotion, setReduceMotion] = useStoredSetting('appearance.reduceMotion', 'System');
  const [confetti, setConfetti] = useStoredSetting('appearance.confetti', false);
  const [hideEmail, setHideEmail] = useStoredSetting('appearance.hideEmail', false);

  return (
    <>
      <GroupCard>
        <SettingRow>
          <SettingText label="Theme" desc="Choose between light, dark, or high contrast themes" />
          <SettingsSelect
            label="Theme"
            options={['System', 'Light', 'Dark', 'High Contrast']}
            value={theme}
            onChange={setTheme}
          />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Agent Conversations">
        <SliderRow
          label="Tool Call Density"
          desc="Adjust how much detail is shown for tool calls"
          min={0} max={100} value={density} onChange={setDensity}
          startLabel="Compact" endLabel="Detailed"
        />
        <SliderRow
          label="Chat Width"
          desc="Set the maximum width of Agent conversations"
          min={480} max={1200} step={20} value={chatWidth} onChange={setChatWidth}
          startLabel="Narrow" centreLabel={`${chatWidth}px`} endLabel="Wide"
        />
        <SettingRow>
          <SettingText label="Code Block Word Wrap" desc="Wrap long lines in Agent conversation code blocks" />
          <Toggle label="Code Block Word Wrap" checked={wordWrap} onChange={setWordWrap} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Themed Diff Backgrounds" desc="Use themed background colors for inline code diffs" />
          <Toggle label="Themed Diff Backgrounds" checked={themedDiff} onChange={setThemedDiff} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Colors">
        <SliderRow
          label="Hue"
          desc="Choose a tint color"
          min={0} max={100} value={hue} onChange={setHue}
          swatch={`hsl(${hue} 55% 88%)`}
        />
        <SliderRow
          label="Intensity"
          desc="Control how strongly the tint is applied"
          min={0} max={100} value={intensity} onChange={setIntensity}
          endValueLabel={`${intensity}%`}
        />
        <SettingRow>
          <SettingText label="Reduce Transparency" desc="Replace translucent surfaces with opaque backgrounds" />
          <Toggle label="Reduce Transparency" checked={reduceTransparency} onChange={setReduceTransparency} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Typography">
        <SettingRow>
          <SettingText label="Zoom" desc="Scale of the whole Redchats window, the same as Zoom In and Zoom Out" />
          <Stepper label="Zoom" value={zoom} min={50} max={200} step={10} suffix="%" onChange={setZoom} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Code Font Size" desc="Font size for code editors and diffs" />
          <Stepper label="Code Font Size" value={fontSize} min={8} max={28} onChange={setFontSize} />
        </SettingRow>
        <SettingRow>
          <SettingText label="UI Font Family" desc="Override the Redchats user interface typeface" />
          <SettingsSelect
            label="UI Font Family"
            options={['System font']}
            value={uiFont}
            onChange={setUiFont}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="Code Font Family" desc="Override the font for code editors and diffs" />
          <FontSelect value={codeFont} onChange={setCodeFont} />
        </SettingRow>
        <div className="cm-font-preview" aria-hidden="true">
          <div className="del"><span className="cm-font-ln">1</span><span className="kw">return</span> <span className="var">a</span> + <span className="var">b</span>;</div>
          <div className="add"><span className="cm-font-ln">1</span><span className="kw">const</span> <span className="var">result</span> = <span className="var">a</span> + <span className="var">b</span>;</div>
          <div className="add"><span className="cm-font-ln">2</span><span className="kw">return</span> <span className="var">result</span>;</div>
        </div>
      </GroupCard>

      <GroupCard label="High Contrast">
        <SettingRow>
          <SettingText label="Follow System High Contrast" desc="Switch to a high contrast theme when your OS is in a high contrast mode" />
          <Toggle label="Follow System High Contrast" checked={followContrast} onChange={setFollowContrast} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Motion">
        <SettingRow>
          <SettingText label="Reduce Motion" desc="Minimize interface animations. System follows your OS preference." />
          <SettingsSelect
            label="Reduce Motion"
            options={['System', 'On', 'Off']}
            value={reduceMotion}
            onChange={setReduceMotion}
          />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Fun">
        <SettingRow>
          <SettingText label="Give the Agent a Confetti Cannon" desc="Allow the agent to celebrate with a shower of confetti" />
          <Toggle label="Give the Agent a Confetti Cannon" checked={confetti} onChange={setConfetti} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Privacy">
        <SettingRow>
          <SettingText label="Hide Email Address" desc="Partially mask your email address in the Redchats user interface" />
          <Toggle label="Hide Email Address" checked={hideEmail} onChange={setHideEmail} />
        </SettingRow>
      </GroupCard>
    </>
  );
}
