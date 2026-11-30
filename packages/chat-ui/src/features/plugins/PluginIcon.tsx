import { useState } from 'react';
import {
  Mail,
  ChartColumn,
  FilePenLine,
  Layers,
  Palette,
  Search,
  Workflow,
  WandSparkles,
} from 'lucide-react';
import type { PluginManifest } from './types';
export default function PluginIcon({ manifest }: { manifest: PluginManifest }) {
  const [failed, setFailed] = useState('');
  const iconURL = manifest.iconUrl;
  const Icon =
    manifest.slug === 'gmail'
      ? Mail
      : manifest.slug === 'plugin-creator'
        ? WandSparkles
        : manifest.slug === 'linear-workspace'
          ? Layers
          : manifest.slug === 'canva-design'
            ? Palette
            : manifest.category === 'Writing'
              ? FilePenLine
              : manifest.category === 'Research'
                ? Search
                : manifest.category === 'Data'
                  ? ChartColumn
                  : Workflow;
  return (
    <span
      className={`plugin-directory-icon plugin-icon-${manifest.category.toLowerCase().replace(/[^a-z]/g, '')}`}
    >
      {iconURL && iconURL !== failed ? (
        <img
          src={iconURL}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(iconURL)}
        />
      ) : (
        <Icon size={20} strokeWidth={1.6} />
      )}
    </span>
  );
}
