/**
 * The app's one icon set (ADR-016): Phosphor Icons (`@phosphor-icons/react`, MIT, ASSETS.md), drawn
 * in the "regular" weight, with "fill" for a state that is on (playing, a keyframe here, a star
 * earned). Every icon in the app is imported from this file, so they all come from one family and
 * read alike; a test fails if a component imports an icon from anywhere else, or draws one as a
 * character (✕, ✓, ★, ▶, ♪…).
 *
 * The icons are built into the site's code: nothing is fetched to draw them (RULES 2). Next only
 * bundles the ones named here (`optimizePackageImports` in `next.config.ts`).
 *
 * Sizes: 12 in dense rows, 14 to 16 beside words, 15 to 17 for icon-only buttons, 19 in the editor's rail,
 * 20 in the studio's dock.
 */
export type { Icon, IconProps, IconWeight } from "@phosphor-icons/react";
export {
  // moving about
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  ArrowCounterClockwiseIcon,
  ArrowsOutLineHorizontalIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CaretUpIcon,
  // closing, confirming, telling
  CheckIcon,
  CheckCircleIcon,
  InfoIcon,
  SpinnerIcon,
  WarningIcon,
  XCircleIcon,
  XIcon,
  // the studio's dock
  CameraIcon,
  LightbulbIcon,
  PackageIcon,
  PersonSimpleWalkIcon,
  PlayCircleIcon,
  ShareNetworkIcon,
  StackSimpleIcon,
  StarIcon,
  // files and storage
  DownloadSimpleIcon,
  UploadSimpleIcon,
  ExportIcon,
  FloppyDiskIcon,
  FolderOpenIcon,
  ShieldCheckIcon,
  // the editor: media and the library
  FilmStripIcon,
  ImageSquareIcon,
  IntersectIcon,
  MusicNotesIcon,
  PaletteIcon,
  SlidersHorizontalIcon,
  SparkleIcon,
  StickerIcon,
  TextTIcon,
  // the editor: playing
  PauseIcon,
  PlayIcon,
  SkipBackIcon,
  SkipForwardIcon,
  CornersOutIcon,
  CornersInIcon,
  GridNineIcon,
  MonitorPlayIcon,
  // the landing page's video player
  RepeatIcon,
  SpeakerHighIcon,
  SpeakerLowIcon,
  SpeakerSlashIcon,
  SpeakerXIcon,
  // the editor: stage D (timeline tools, layers and sound, output, templates)
  CropIcon,
  FlagIcon,
  GifIcon,
  LightningIcon,
  MagicWandIcon,
  MagnetIcon,
  MicrophoneIcon,
  PictureInPictureIcon,
  RecordIcon,
  RewindIcon,
  SnowflakeIcon,
  StopIcon,
  WaveformIcon,
  // the editor: editing
  ClipboardTextIcon,
  CopyIcon,
  CursorClickIcon,
  EyeIcon,
  DiamondIcon,
  DotsThreeIcon,
  GaugeIcon,
  KeyboardIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  PlusIcon,
  ScissorsIcon,
  SquareSplitHorizontalIcon,
  StackPlusIcon,
  TrashIcon,
  DatabaseIcon,
} from "@phosphor-icons/react";
