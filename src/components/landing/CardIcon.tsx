"use client";

import {
  CameraIcon,
  ClipboardTextIcon,
  CropIcon,
  DownloadSimpleIcon,
  FilmStripIcon,
  FloppyDiskIcon,
  FolderOpenIcon,
  GaugeIcon,
  ImageSquareIcon,
  LightbulbIcon,
  MonitorPlayIcon,
  MusicNotesIcon,
  PackageIcon,
  PersonSimpleWalkIcon,
  RecordIcon,
  ScissorsIcon,
  ShareNetworkIcon,
  ShieldCheckIcon,
  SparkleIcon,
  StackSimpleIcon,
  type Icon,
} from "@/components/ui/icons";

/**
 * The small icon beside a card's title. The icons come from the app's one icon set (`ui/icons.ts`, RULES 16a), which can
 * only be imported in client code, so the cards (server components) name an icon here by a string. Decorative: the title says it.
 */
const ICONS = {
  lights: LightbulbIcon,
  setups: SparkleIcon,
  walk: PersonSimpleWalkIcon,
  lens: CameraIcon,
  frame: CropIcon,
  quality: GaugeIcon,
  png: DownloadSimpleIcon,
  record: RecordIcon,
  sharp: MonitorPlayIcon,
  song: MusicNotesIcon,
  cut: ScissorsIcon,
  cutout: ImageSquareIcon,
  relief: StackSimpleIcon,
  model: PackageIcon,
  noaccount: ShieldCheckIcon,
  stays: FolderOpenIcon,
  saves: FloppyDiskIcon,
  share: ShareNetworkIcon,
  video: FilmStripIcon,
  download: DownloadSimpleIcon,
  brief: ClipboardTextIcon,
  gallery: ImageSquareIcon,
} satisfies Record<string, Icon>;

export type CardIconName = keyof typeof ICONS;

export function CardIcon({ name }: { name: CardIconName }) {
  const I = ICONS[name];
  return <I size={16} aria-hidden className="shrink-0 text-[var(--lp-text)]" />;
}
