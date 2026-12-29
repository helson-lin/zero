import { createElement, type ComponentType } from "react";
// oxlint-disable-next-line eslint/no-restricted-imports -- Only the browser fallbacks below are referenced. PR glyphs stay in pullRequestIcons.
import * as web from "lucide-react";
import type { AppIcon, AppIconProps } from "./desktopIcons";
import { getDesktopIcons, type DesktopIcons } from "./desktopIconRegistry";

export type { AppIcon, AppIconProps };
export { getDesktopIcons };

type DesktopIconKey = {
  [K in keyof DesktopIcons]: DesktopIcons[K] extends AppIcon ? K : never;
}[keyof DesktopIcons];

// Resolves the preloaded Electron icon set at render time so this module stays synchronous
// without a top-level await that fractures Rolldown's startup chunk graph.
export function withDesktopIcon(
  key: DesktopIconKey,
  Fallback: ComponentType<AppIconProps>,
): AppIcon {
  const Icon: AppIcon = (props) => createElement(getDesktopIcons()?.[key] ?? Fallback, props);
  Icon.displayName = key;
  return Icon;
}

export const ActivityIcon = /* @__PURE__ */ withDesktopIcon("ActivityIcon", web.ActivityIcon);
export const AlarmClockIcon = /* @__PURE__ */ withDesktopIcon("AlarmClockIcon", web.AlarmClockIcon);
export const AlarmClockOffIcon = /* @__PURE__ */ withDesktopIcon(
  "AlarmClockOffIcon",
  web.AlarmClockOffIcon,
);
export const AlertTriangleIcon = /* @__PURE__ */ withDesktopIcon(
  "AlertTriangleIcon",
  web.AlertTriangleIcon,
);
export const AppWindowIcon = /* @__PURE__ */ withDesktopIcon("AppWindowIcon", web.AppWindowIcon);
export const ArchiveIcon = /* @__PURE__ */ withDesktopIcon("ArchiveIcon", web.ArchiveIcon);
const ArchiveXIcon = /* @__PURE__ */ withDesktopIcon("ArchiveXIcon", web.ArchiveXIcon);
export const ArrowDownIcon = /* @__PURE__ */ withDesktopIcon("ArrowDownIcon", web.ArrowDownIcon);
export const ArrowDownUpIcon = /* @__PURE__ */ withDesktopIcon(
  "ArrowDownUpIcon",
  web.ArrowDownUpIcon,
);
export const ArrowLeftIcon = /* @__PURE__ */ withDesktopIcon("ArrowLeftIcon", web.ArrowLeftIcon);
export const ArrowRightIcon = /* @__PURE__ */ withDesktopIcon("ArrowRightIcon", web.ArrowRightIcon);
export const ArrowRightLeftIcon = /* @__PURE__ */ withDesktopIcon(
  "ArrowRightLeftIcon",
  web.ArrowRightLeftIcon,
);
export const ArrowUpCircleIcon = /* @__PURE__ */ withDesktopIcon(
  "ArrowUpCircleIcon",
  web.ArrowUpCircleIcon,
);
export const ArrowUpDownIcon = /* @__PURE__ */ withDesktopIcon(
  "ArrowUpDownIcon",
  web.ArrowUpDownIcon,
);
export const ArrowUpIcon = /* @__PURE__ */ withDesktopIcon("ArrowUpIcon", web.ArrowUpIcon);
export const ArrowUpLeftIcon = /* @__PURE__ */ withDesktopIcon(
  "ArrowUpLeftIcon",
  web.ArrowUpLeftIcon,
);
export const ArrowUpRightIcon = /* @__PURE__ */ withDesktopIcon(
  "ArrowUpRightIcon",
  web.ArrowUpRightIcon,
);
export const AtSignIcon = /* @__PURE__ */ withDesktopIcon("AtSignIcon", web.AtSignIcon);
export const AudioLinesIcon = /* @__PURE__ */ withDesktopIcon("AudioLinesIcon", web.AudioLinesIcon);
export const BatteryIcon = /* @__PURE__ */ withDesktopIcon("BatteryIcon", web.BatteryIcon);
export const BlocksIcon = /* @__PURE__ */ withDesktopIcon("BlocksIcon", web.BlocksIcon);
export const BookMarkedIcon = /* @__PURE__ */ withDesktopIcon("BookMarkedIcon", web.BookMarkedIcon);
export const BookOpenIcon = /* @__PURE__ */ withDesktopIcon("BookOpenIcon", web.BookOpenIcon);
export const BookmarkIcon = /* @__PURE__ */ withDesktopIcon("BookmarkIcon", web.BookmarkIcon);
export const BotIcon = /* @__PURE__ */ withDesktopIcon("BotIcon", web.BotIcon);
export const BoxIcon = /* @__PURE__ */ withDesktopIcon("BoxIcon", web.BoxIcon);
export const BrainIcon = /* @__PURE__ */ withDesktopIcon("BrainIcon", web.BrainIcon);
export const BugIcon = /* @__PURE__ */ withDesktopIcon("BugIcon", web.BugIcon);
export const BuildingIcon = /* @__PURE__ */ withDesktopIcon("BuildingIcon", web.BuildingIcon);
export const CableIcon = /* @__PURE__ */ withDesktopIcon("CableIcon", web.CableIcon);
export const CalendarArrowDownIcon = /* @__PURE__ */ withDesktopIcon(
  "CalendarArrowDownIcon",
  web.CalendarArrowDownIcon,
);
export const CalendarArrowUpIcon = /* @__PURE__ */ withDesktopIcon(
  "CalendarArrowUpIcon",
  web.CalendarArrowUpIcon,
);
export const CalendarClockIcon = /* @__PURE__ */ withDesktopIcon(
  "CalendarClockIcon",
  web.CalendarClockIcon,
);
export const CalendarIcon = /* @__PURE__ */ withDesktopIcon("CalendarIcon", web.CalendarIcon);
const CameraIcon = /* @__PURE__ */ withDesktopIcon("CameraIcon", web.CameraIcon);
export const ChartNoAxesColumnIcon = /* @__PURE__ */ withDesktopIcon(
  "ChartNoAxesColumnIcon",
  web.ChartNoAxesColumnIcon,
);
export const CheckIcon = /* @__PURE__ */ withDesktopIcon("CheckIcon", web.CheckIcon);
export const CheckCheckIcon = /* @__PURE__ */ withDesktopIcon("CheckCheckIcon", web.CheckCheckIcon);
export const CheckCircle2Icon = /* @__PURE__ */ withDesktopIcon(
  "CheckCircle2Icon",
  web.CheckCircle2Icon,
);
export const ChevronDownIcon = /* @__PURE__ */ withDesktopIcon(
  "ChevronDownIcon",
  web.ChevronDownIcon,
);
export const ChevronLeftIcon = /* @__PURE__ */ withDesktopIcon(
  "ChevronLeftIcon",
  web.ChevronLeftIcon,
);
export const ChevronRightIcon = /* @__PURE__ */ withDesktopIcon(
  "ChevronRightIcon",
  web.ChevronRightIcon,
);
export const ChevronUpIcon = /* @__PURE__ */ withDesktopIcon("ChevronUpIcon", web.ChevronUpIcon);
export const ChevronsDownUpIcon = /* @__PURE__ */ withDesktopIcon(
  "ChevronsDownUpIcon",
  web.ChevronsDownUpIcon,
);
export const ChevronsLeftRightEllipsisIcon = /* @__PURE__ */ withDesktopIcon(
  "ChevronsLeftRightEllipsisIcon",
  web.ChevronsLeftRightEllipsisIcon,
);
export const ChevronsUpDownIcon = /* @__PURE__ */ withDesktopIcon(
  "ChevronsUpDownIcon",
  web.ChevronsUpDownIcon,
);
export const CircleAlertIcon = /* @__PURE__ */ withDesktopIcon(
  "CircleAlertIcon",
  web.CircleAlertIcon,
);
export const CircleArrowUpIcon = /* @__PURE__ */ withDesktopIcon(
  "CircleArrowUpIcon",
  web.CircleArrowUpIcon,
);
export const CircleCheckIcon = /* @__PURE__ */ withDesktopIcon(
  "CircleCheckIcon",
  web.CircleCheckIcon,
);
export const CircleDashedIcon = /* @__PURE__ */ withDesktopIcon(
  "CircleDashedIcon",
  web.CircleDashedIcon,
);
export const CircleDotDashedIcon = /* @__PURE__ */ withDesktopIcon(
  "CircleDotDashedIcon",
  web.CircleDotDashedIcon,
);
export const CircleDotIcon = /* @__PURE__ */ withDesktopIcon("CircleDotIcon", web.CircleDotIcon);
export const CircleHelpIcon = /* @__PURE__ */ withDesktopIcon("CircleHelpIcon", web.CircleHelpIcon);
export const CircleIcon = /* @__PURE__ */ withDesktopIcon("CircleIcon", web.CircleIcon);
export const CircleSlashIcon = /* @__PURE__ */ withDesktopIcon(
  "CircleSlashIcon",
  web.CircleSlashIcon,
);
export const CircleStopIcon = /* @__PURE__ */ withDesktopIcon("CircleStopIcon", web.CircleStopIcon);
export const CircleXIcon = /* @__PURE__ */ withDesktopIcon("CircleXIcon", web.CircleXIcon);
export const ClipboardCopyIcon = /* @__PURE__ */ withDesktopIcon(
  "ClipboardCopyIcon",
  web.ClipboardCopyIcon,
);
export const Clock3Icon = /* @__PURE__ */ withDesktopIcon("Clock3Icon", web.Clock3Icon);
export const ClockAlertIcon = /* @__PURE__ */ withDesktopIcon("ClockAlertIcon", web.ClockAlertIcon);
export const ClockIcon = /* @__PURE__ */ withDesktopIcon("ClockIcon", web.ClockIcon);
export const CloudDownloadIcon = /* @__PURE__ */ withDesktopIcon(
  "CloudDownloadIcon",
  web.CloudDownloadIcon,
);
export const CloudIcon = /* @__PURE__ */ withDesktopIcon("CloudIcon", web.CloudIcon);
export const CloudOffIcon = /* @__PURE__ */ withDesktopIcon("CloudOffIcon", web.CloudOffIcon);
export const CloudUploadIcon = /* @__PURE__ */ withDesktopIcon(
  "CloudUploadIcon",
  web.CloudUploadIcon,
);
export const Code2Icon = /* @__PURE__ */ withDesktopIcon("Code2Icon", web.Code2Icon);
export const CodeIcon = /* @__PURE__ */ withDesktopIcon("CodeIcon", web.CodeIcon);
export const Columns2Icon = /* @__PURE__ */ withDesktopIcon("Columns2Icon", web.Columns2Icon);
export const CopyIcon = /* @__PURE__ */ withDesktopIcon("CopyIcon", web.CopyIcon);
export const CornerLeftUpIcon = /* @__PURE__ */ withDesktopIcon(
  "CornerLeftUpIcon",
  web.CornerLeftUpIcon,
);
export const CornerUpRightIcon = /* @__PURE__ */ withDesktopIcon(
  "CornerUpRightIcon",
  web.CornerUpRightIcon,
);
export const CpuIcon = /* @__PURE__ */ withDesktopIcon("CpuIcon", web.CpuIcon);
export const DatabaseIcon = /* @__PURE__ */ withDesktopIcon("DatabaseIcon", web.DatabaseIcon);
export const DownloadIcon = /* @__PURE__ */ withDesktopIcon("DownloadIcon", web.DownloadIcon);
export const EllipsisIcon = /* @__PURE__ */ withDesktopIcon("EllipsisIcon", web.EllipsisIcon);
export const EraserIcon = /* @__PURE__ */ withDesktopIcon("EraserIcon", web.EraserIcon);
export const ExternalLinkIcon = /* @__PURE__ */ withDesktopIcon(
  "ExternalLinkIcon",
  web.ExternalLinkIcon,
);
export const EyeIcon = /* @__PURE__ */ withDesktopIcon("EyeIcon", web.EyeIcon);
export const EyeOffIcon = /* @__PURE__ */ withDesktopIcon("EyeOffIcon", web.EyeOffIcon);
export const FileCode2Icon = /* @__PURE__ */ withDesktopIcon("FileCode2Icon", web.FileCode2Icon);
export const FileDiffIcon = /* @__PURE__ */ withDesktopIcon("FileDiffIcon", web.FileDiffIcon);
export const FileIcon = /* @__PURE__ */ withDesktopIcon("FileIcon", web.FileIcon);
export const FileJsonIcon = /* @__PURE__ */ withDesktopIcon("FileJsonIcon", web.FileJsonIcon);
export const FileSearchIcon = /* @__PURE__ */ withDesktopIcon("FileSearchIcon", web.FileSearchIcon);
export const FileSpreadsheetIcon = /* @__PURE__ */ withDesktopIcon(
  "FileSpreadsheetIcon",
  web.FileSpreadsheetIcon,
);
export const FileTextIcon = /* @__PURE__ */ withDesktopIcon("FileTextIcon", web.FileTextIcon);
const FilesIcon = /* @__PURE__ */ withDesktopIcon("FilesIcon", web.FilesIcon);
export const FilmIcon = /* @__PURE__ */ withDesktopIcon("FilmIcon", web.FilmIcon);
export const FingerprintPatternIcon = /* @__PURE__ */ withDesktopIcon(
  "FingerprintPatternIcon",
  web.FingerprintPatternIcon,
);
export const FlaskConicalIcon = /* @__PURE__ */ withDesktopIcon(
  "FlaskConicalIcon",
  web.FlaskConicalIcon,
);
export const FlaskConicalOffIcon = /* @__PURE__ */ withDesktopIcon(
  "FlaskConicalOffIcon",
  web.FlaskConicalOffIcon,
);
export const FoldVerticalIcon = /* @__PURE__ */ withDesktopIcon(
  "FoldVerticalIcon",
  web.FoldVerticalIcon,
);
export const FolderClosedIcon = /* @__PURE__ */ withDesktopIcon(
  "FolderClosedIcon",
  web.FolderClosedIcon,
);
export const FolderCodeIcon = /* @__PURE__ */ withDesktopIcon("FolderCodeIcon", web.FolderCodeIcon);
export const FolderGit2Icon = /* @__PURE__ */ withDesktopIcon("FolderGit2Icon", web.FolderGit2Icon);
export const FolderGitIcon = /* @__PURE__ */ withDesktopIcon("FolderGitIcon", web.FolderGitIcon);
export const FolderIcon = /* @__PURE__ */ withDesktopIcon("FolderIcon", web.FolderIcon);
export const FolderOpenIcon = /* @__PURE__ */ withDesktopIcon("FolderOpenIcon", web.FolderOpenIcon);
export const FolderPlusIcon = /* @__PURE__ */ withDesktopIcon("FolderPlusIcon", web.FolderPlusIcon);
export const FolderSearchIcon = /* @__PURE__ */ withDesktopIcon(
  "FolderSearchIcon",
  web.FolderSearchIcon,
);
export const FolderTreeIcon = /* @__PURE__ */ withDesktopIcon("FolderTreeIcon", web.FolderTreeIcon);
export const FolderXIcon = /* @__PURE__ */ withDesktopIcon("FolderXIcon", web.FolderXIcon);
export const GaugeIcon = /* @__PURE__ */ withDesktopIcon("GaugeIcon", web.GaugeIcon);
export const GiftIcon = /* @__PURE__ */ withDesktopIcon("GiftIcon", web.GiftIcon);
export const GitBranchIcon = /* @__PURE__ */ withDesktopIcon("GitBranchIcon", web.GitBranchIcon);
export const GitBranchPlusIcon = /* @__PURE__ */ withDesktopIcon(
  "GitBranchPlusIcon",
  web.GitBranchPlusIcon,
);
export const GitCommitHorizontalIcon = /* @__PURE__ */ withDesktopIcon(
  "GitCommitHorizontalIcon",
  web.GitCommitHorizontalIcon,
);
export const GitCommitIcon = /* @__PURE__ */ withDesktopIcon("GitCommitIcon", web.GitCommitIcon);
export const GitForkIcon = /* @__PURE__ */ withDesktopIcon("GitForkIcon", web.GitForkIcon);
export const GlobeIcon = /* @__PURE__ */ withDesktopIcon("GlobeIcon", web.GlobeIcon);
const Globe2Icon = /* @__PURE__ */ withDesktopIcon("Globe2Icon", web.Globe2Icon);
export const GripVerticalIcon = /* @__PURE__ */ withDesktopIcon(
  "GripVerticalIcon",
  web.GripVerticalIcon,
);
export const HammerIcon = /* @__PURE__ */ withDesktopIcon("HammerIcon", web.HammerIcon);
export const HardDriveIcon = /* @__PURE__ */ withDesktopIcon("HardDriveIcon", web.HardDriveIcon);
export const HashIcon = /* @__PURE__ */ withDesktopIcon("HashIcon", web.HashIcon);
export const HeadphonesIcon = /* @__PURE__ */ withDesktopIcon("HeadphonesIcon", web.HeadphonesIcon);
export const HistoryIcon = /* @__PURE__ */ withDesktopIcon("HistoryIcon", web.HistoryIcon);
const HomeIcon = /* @__PURE__ */ withDesktopIcon("HomeIcon", web.HomeIcon);
export const HourglassIcon = /* @__PURE__ */ withDesktopIcon("HourglassIcon", web.HourglassIcon);
export const ImageIcon = /* @__PURE__ */ withDesktopIcon("ImageIcon", web.ImageIcon);
export const InboxIcon = /* @__PURE__ */ withDesktopIcon("InboxIcon", web.InboxIcon);
export const InfoIcon = /* @__PURE__ */ withDesktopIcon("InfoIcon", web.InfoIcon);
export const KeyRoundIcon = /* @__PURE__ */ withDesktopIcon("KeyRoundIcon", web.KeyRoundIcon);
export const KeyboardIcon = /* @__PURE__ */ withDesktopIcon("KeyboardIcon", web.KeyboardIcon);
export const LanguagesIcon = /* @__PURE__ */ withDesktopIcon("LanguagesIcon", web.LanguagesIcon);
export const LaptopIcon = /* @__PURE__ */ withDesktopIcon("LaptopIcon", web.LaptopIcon);
export const LayersIcon = /* @__PURE__ */ withDesktopIcon("LayersIcon", web.LayersIcon);
export const LayoutGridIcon = /* @__PURE__ */ withDesktopIcon("LayoutGridIcon", web.LayoutGridIcon);
export const LightbulbIcon = /* @__PURE__ */ withDesktopIcon("LightbulbIcon", web.LightbulbIcon);
export const Link2Icon = /* @__PURE__ */ withDesktopIcon("Link2Icon", web.Link2Icon);
export const Link2OffIcon = /* @__PURE__ */ withDesktopIcon("Link2OffIcon", web.Link2OffIcon);
export const LinkIcon = /* @__PURE__ */ withDesktopIcon("LinkIcon", web.LinkIcon);
export const ListChecksIcon = /* @__PURE__ */ withDesktopIcon("ListChecksIcon", web.ListChecksIcon);
export const ListFilterIcon = /* @__PURE__ */ withDesktopIcon("ListFilterIcon", web.ListFilterIcon);
export const ListPlusIcon = /* @__PURE__ */ withDesktopIcon("ListPlusIcon", web.ListPlusIcon);
export const ListTodoIcon = /* @__PURE__ */ withDesktopIcon("ListTodoIcon", web.ListTodoIcon);
export const ListTreeIcon = /* @__PURE__ */ withDesktopIcon("ListTreeIcon", web.ListTreeIcon);
export const LoaderCircleIcon = /* @__PURE__ */ withDesktopIcon(
  "LoaderCircleIcon",
  web.LoaderCircleIcon,
);
export const LockIcon = /* @__PURE__ */ withDesktopIcon("LockIcon", web.LockIcon);
export const LockOpenIcon = /* @__PURE__ */ withDesktopIcon("LockOpenIcon", web.LockOpenIcon);
export const LogInIcon = /* @__PURE__ */ withDesktopIcon("LogInIcon", web.LogInIcon);
export const MailIcon = /* @__PURE__ */ withDesktopIcon("MailIcon", web.MailIcon);
export const MailOpenIcon = /* @__PURE__ */ withDesktopIcon("MailOpenIcon", web.MailOpenIcon);
export const MaximizeIcon = /* @__PURE__ */ withDesktopIcon("MaximizeIcon", web.MaximizeIcon);
export const Maximize2Icon = /* @__PURE__ */ withDesktopIcon("Maximize2Icon", web.Maximize2Icon);
export const MemoryStickIcon = /* @__PURE__ */ withDesktopIcon(
  "MemoryStickIcon",
  web.MemoryStickIcon,
);
export const MessageCircleIcon = /* @__PURE__ */ withDesktopIcon(
  "MessageCircleIcon",
  web.MessageCircleIcon,
);
export const MessageCircleQuestionIcon = /* @__PURE__ */ withDesktopIcon(
  "MessageCircleQuestionIcon",
  web.MessageCircleQuestionIcon,
);
export const MessageSquareDashedIcon = /* @__PURE__ */ withDesktopIcon(
  "MessageSquareDashedIcon",
  web.MessageSquareDashedIcon,
);
export const MessageSquareIcon = /* @__PURE__ */ withDesktopIcon(
  "MessageSquareIcon",
  web.MessageSquareIcon,
);
export const MessageSquareOffIcon = /* @__PURE__ */ withDesktopIcon(
  "MessageSquareOffIcon",
  web.MessageSquareOffIcon,
);
export const MessageSquarePlusIcon = /* @__PURE__ */ withDesktopIcon(
  "MessageSquarePlusIcon",
  web.MessageSquarePlusIcon,
);
export const MessageSquareTextIcon = /* @__PURE__ */ withDesktopIcon(
  "MessageSquareTextIcon",
  web.MessageSquareTextIcon,
);
export const MessageSquareWarningIcon = /* @__PURE__ */ withDesktopIcon(
  "MessageSquareWarningIcon",
  web.MessageSquareWarningIcon,
);
export const MessagesSquareIcon = /* @__PURE__ */ withDesktopIcon(
  "MessagesSquareIcon",
  web.MessagesSquareIcon,
);
export const MicIcon = /* @__PURE__ */ withDesktopIcon("MicIcon", web.MicIcon);
export const MicOffIcon = /* @__PURE__ */ withDesktopIcon("MicOffIcon", web.MicOffIcon);
export const Minimize2Icon = /* @__PURE__ */ withDesktopIcon("Minimize2Icon", web.Minimize2Icon);
export const MinusIcon = /* @__PURE__ */ withDesktopIcon("MinusIcon", web.MinusIcon);
export const MonitorIcon = /* @__PURE__ */ withDesktopIcon("MonitorIcon", web.MonitorIcon);
export const MonitorSmartphoneIcon = /* @__PURE__ */ withDesktopIcon(
  "MonitorSmartphoneIcon",
  web.MonitorSmartphoneIcon,
);
export const MonitorUpIcon = /* @__PURE__ */ withDesktopIcon("MonitorUpIcon", web.MonitorUpIcon);
export const MoonIcon = /* @__PURE__ */ withDesktopIcon("MoonIcon", web.MoonIcon);
export const MoreHorizontalIcon = /* @__PURE__ */ withDesktopIcon(
  "MoreHorizontalIcon",
  web.MoreHorizontalIcon,
);
const MoreVerticalIcon = /* @__PURE__ */ withDesktopIcon("MoreVerticalIcon", web.MoreVerticalIcon);
export const MousePointer2Icon = /* @__PURE__ */ withDesktopIcon(
  "MousePointer2Icon",
  web.MousePointer2Icon,
);
export const MousePointerClickIcon = /* @__PURE__ */ withDesktopIcon(
  "MousePointerClickIcon",
  web.MousePointerClickIcon,
);
export const MoveUpRightIcon = /* @__PURE__ */ withDesktopIcon(
  "MoveUpRightIcon",
  web.MoveUpRightIcon,
);
export const NetworkIcon = /* @__PURE__ */ withDesktopIcon("NetworkIcon", web.NetworkIcon);
export const OctagonAlertIcon = /* @__PURE__ */ withDesktopIcon(
  "OctagonAlertIcon",
  web.OctagonAlertIcon,
);
export const OctagonXIcon = /* @__PURE__ */ withDesktopIcon("OctagonXIcon", web.OctagonXIcon);
export const PackageIcon = /* @__PURE__ */ withDesktopIcon("PackageIcon", web.PackageIcon);
export const PackagePlusIcon = /* @__PURE__ */ withDesktopIcon(
  "PackagePlusIcon",
  web.PackagePlusIcon,
);
export const PaintbrushIcon = /* @__PURE__ */ withDesktopIcon("PaintbrushIcon", web.PaintbrushIcon);
export const PaletteIcon = /* @__PURE__ */ withDesktopIcon("PaletteIcon", web.PaletteIcon);
export const PanelBottomIcon = /* @__PURE__ */ withDesktopIcon(
  "PanelBottomIcon",
  web.PanelBottomIcon,
);
export const PanelLeftCloseIcon = /* @__PURE__ */ withDesktopIcon(
  "PanelLeftCloseIcon",
  web.PanelLeftCloseIcon,
);
export const PanelLeftIcon = /* @__PURE__ */ withDesktopIcon("PanelLeftIcon", web.PanelLeftIcon);
export const PanelRightIcon = /* @__PURE__ */ withDesktopIcon("PanelRightIcon", web.PanelRightIcon);
export const PanelsTopLeftIcon = /* @__PURE__ */ withDesktopIcon(
  "PanelsTopLeftIcon",
  web.PanelsTopLeftIcon,
);
export const PaperclipIcon = /* @__PURE__ */ withDesktopIcon("PaperclipIcon", web.PaperclipIcon);
export const PauseIcon = /* @__PURE__ */ withDesktopIcon("PauseIcon", web.PauseIcon);
export const PenLineIcon = /* @__PURE__ */ withDesktopIcon("PenLineIcon", web.PenLineIcon);
export const PencilIcon = /* @__PURE__ */ withDesktopIcon("PencilIcon", web.PencilIcon);
const PictureInPicture2Icon = /* @__PURE__ */ withDesktopIcon(
  "PictureInPicture2Icon",
  web.PictureInPicture2Icon,
);
export const PilcrowIcon = /* @__PURE__ */ withDesktopIcon("PilcrowIcon", web.PilcrowIcon);
export const PinIcon = /* @__PURE__ */ withDesktopIcon("PinIcon", web.PinIcon);
export const PinOffIcon = /* @__PURE__ */ withDesktopIcon("PinOffIcon", web.PinOffIcon);
export const PlayIcon = /* @__PURE__ */ withDesktopIcon("PlayIcon", web.PlayIcon);
export const Plug2Icon = /* @__PURE__ */ withDesktopIcon("Plug2Icon", web.Plug2Icon);
export const PlugIcon = /* @__PURE__ */ withDesktopIcon("PlugIcon", web.PlugIcon);
export const PlusIcon = /* @__PURE__ */ withDesktopIcon("PlusIcon", web.PlusIcon);
const PowerIcon = /* @__PURE__ */ withDesktopIcon("PowerIcon", web.PowerIcon);
export const PresentationIcon = /* @__PURE__ */ withDesktopIcon(
  "PresentationIcon",
  web.PresentationIcon,
);
export const QrCodeIcon = /* @__PURE__ */ withDesktopIcon("QrCodeIcon", web.QrCodeIcon);
export const QuoteIcon = /* @__PURE__ */ withDesktopIcon("QuoteIcon", web.QuoteIcon);
const RadioTowerIcon = /* @__PURE__ */ withDesktopIcon("RadioTowerIcon", web.RadioTowerIcon);
export const Redo2Icon = /* @__PURE__ */ withDesktopIcon("Redo2Icon", web.Redo2Icon);
export const RefreshCwIcon = /* @__PURE__ */ withDesktopIcon("RefreshCwIcon", web.RefreshCwIcon);
export const ReplyIcon = /* @__PURE__ */ withDesktopIcon("ReplyIcon", web.ReplyIcon);
export const RotateCcwIcon = /* @__PURE__ */ withDesktopIcon("RotateCcwIcon", web.RotateCcwIcon);
export const RotateCwIcon = /* @__PURE__ */ withDesktopIcon("RotateCwIcon", web.RotateCwIcon);
export const RouteIcon = /* @__PURE__ */ withDesktopIcon("RouteIcon", web.RouteIcon);
export const Rows3Icon = /* @__PURE__ */ withDesktopIcon("Rows3Icon", web.Rows3Icon);
export const ScaleIcon = /* @__PURE__ */ withDesktopIcon("ScaleIcon", web.ScaleIcon);
export const ScanIcon = /* @__PURE__ */ withDesktopIcon("ScanIcon", web.ScanIcon);
export const ScrollTextIcon = /* @__PURE__ */ withDesktopIcon("ScrollTextIcon", web.ScrollTextIcon);
export const SearchIcon = /* @__PURE__ */ withDesktopIcon("SearchIcon", web.SearchIcon);
export const SendIcon = /* @__PURE__ */ withDesktopIcon("SendIcon", web.SendIcon);
export const ServerIcon = /* @__PURE__ */ withDesktopIcon("ServerIcon", web.ServerIcon);
export const Settings2Icon = /* @__PURE__ */ withDesktopIcon("Settings2Icon", web.Settings2Icon);
export const SettingsIcon = /* @__PURE__ */ withDesktopIcon("SettingsIcon", web.SettingsIcon);
export const ShieldAlertIcon = /* @__PURE__ */ withDesktopIcon(
  "ShieldAlertIcon",
  web.ShieldAlertIcon,
);
export const ShieldCheckIcon = /* @__PURE__ */ withDesktopIcon(
  "ShieldCheckIcon",
  web.ShieldCheckIcon,
);
export const ShieldIcon = /* @__PURE__ */ withDesktopIcon("ShieldIcon", web.ShieldIcon);
export const ShieldOffIcon = /* @__PURE__ */ withDesktopIcon("ShieldOffIcon", web.ShieldOffIcon);
export const ShieldQuestionIcon = /* @__PURE__ */ withDesktopIcon(
  "ShieldQuestionIcon",
  web.ShieldQuestionIcon,
);
export const ShuffleIcon = /* @__PURE__ */ withDesktopIcon("ShuffleIcon", web.ShuffleIcon);
export const SlidersHorizontalIcon = /* @__PURE__ */ withDesktopIcon(
  "SlidersHorizontalIcon",
  web.SlidersHorizontalIcon,
);
export const SmartphoneIcon = /* @__PURE__ */ withDesktopIcon("SmartphoneIcon", web.SmartphoneIcon);
export const SmilePlusIcon = /* @__PURE__ */ withDesktopIcon("SmilePlusIcon", web.SmilePlusIcon);
export const SquareIcon = /* @__PURE__ */ withDesktopIcon("SquareIcon", web.SquareIcon);
export const SquareArrowDownLeftIcon = /* @__PURE__ */ withDesktopIcon(
  "SquareArrowDownLeftIcon",
  web.SquareArrowDownLeftIcon,
);
export const SquareArrowOutUpRightIcon = /* @__PURE__ */ withDesktopIcon(
  "SquareArrowOutUpRightIcon",
  web.SquareArrowOutUpRightIcon,
);
export const SquareDashedIcon = /* @__PURE__ */ withDesktopIcon(
  "SquareDashedIcon",
  web.SquareDashedIcon,
);
export const SquareMenuIcon = /* @__PURE__ */ withDesktopIcon("SquareMenuIcon", web.SquareMenuIcon);
export const SquarePenIcon = /* @__PURE__ */ withDesktopIcon("SquarePenIcon", web.SquarePenIcon);
const SquareSplitHorizontalIcon = /* @__PURE__ */ withDesktopIcon(
  "SquareSplitHorizontalIcon",
  web.SquareSplitHorizontalIcon,
);
const SquareSplitVerticalIcon = /* @__PURE__ */ withDesktopIcon(
  "SquareSplitVerticalIcon",
  web.SquareSplitVerticalIcon,
);
export const StarIcon = /* @__PURE__ */ withDesktopIcon("StarIcon", web.StarIcon);
export const SunIcon = /* @__PURE__ */ withDesktopIcon("SunIcon", web.SunIcon);
export const Table2Icon = /* @__PURE__ */ withDesktopIcon("Table2Icon", web.Table2Icon);
export const TagIcon = /* @__PURE__ */ withDesktopIcon("TagIcon", web.TagIcon);
export const TargetIcon = /* @__PURE__ */ withDesktopIcon("TargetIcon", web.TargetIcon);
export const TerminalIcon = /* @__PURE__ */ withDesktopIcon("TerminalIcon", web.TerminalIcon);
const TerminalSquareIcon = /* @__PURE__ */ withDesktopIcon(
  "TerminalSquareIcon",
  web.TerminalSquareIcon,
);
export const TextIcon = /* @__PURE__ */ withDesktopIcon("TextIcon", web.TextIcon);
export const TextSearchIcon = /* @__PURE__ */ withDesktopIcon("TextSearchIcon", web.TextSearchIcon);
export const TextWrapIcon = /* @__PURE__ */ withDesktopIcon("TextWrapIcon", web.TextWrapIcon);
export const TicketIcon = /* @__PURE__ */ withDesktopIcon("TicketIcon", web.TicketIcon);
export const TimerIcon = /* @__PURE__ */ withDesktopIcon("TimerIcon", web.TimerIcon);
export const Trash2Icon = /* @__PURE__ */ withDesktopIcon("Trash2Icon", web.Trash2Icon);
export const TrendingDownIcon = /* @__PURE__ */ withDesktopIcon(
  "TrendingDownIcon",
  web.TrendingDownIcon,
);
export const TrendingUpIcon = /* @__PURE__ */ withDesktopIcon("TrendingUpIcon", web.TrendingUpIcon);
export const TriangleAlertIcon = /* @__PURE__ */ withDesktopIcon(
  "TriangleAlertIcon",
  web.TriangleAlertIcon,
);
export const TypeIcon = /* @__PURE__ */ withDesktopIcon("TypeIcon", web.TypeIcon);
export const Undo2Icon = /* @__PURE__ */ withDesktopIcon("Undo2Icon", web.Undo2Icon);
export const UnfoldVerticalIcon = /* @__PURE__ */ withDesktopIcon(
  "UnfoldVerticalIcon",
  web.UnfoldVerticalIcon,
);
export const UngroupIcon = /* @__PURE__ */ withDesktopIcon("UngroupIcon", web.UngroupIcon);
export const Unlink2Icon = /* @__PURE__ */ withDesktopIcon("Unlink2Icon", web.Unlink2Icon);
export const UnplugIcon = /* @__PURE__ */ withDesktopIcon("UnplugIcon", web.UnplugIcon);
export const UploadIcon = /* @__PURE__ */ withDesktopIcon("UploadIcon", web.UploadIcon);
export const UserCheckIcon = /* @__PURE__ */ withDesktopIcon("UserCheckIcon", web.UserCheckIcon);
export const UserIcon = /* @__PURE__ */ withDesktopIcon("UserIcon", web.UserIcon);
export const UserLockIcon = /* @__PURE__ */ withDesktopIcon("UserLockIcon", web.UserLockIcon);
export const UserPlusIcon = /* @__PURE__ */ withDesktopIcon("UserPlusIcon", web.UserPlusIcon);
export const UserRoundIcon = /* @__PURE__ */ withDesktopIcon("UserRoundIcon", web.UserRoundIcon);
export const UserRoundXIcon = /* @__PURE__ */ withDesktopIcon("UserRoundXIcon", web.UserRoundXIcon);
export const UsersIcon = /* @__PURE__ */ withDesktopIcon("UsersIcon", web.UsersIcon);
export const Volume2Icon = /* @__PURE__ */ withDesktopIcon("Volume2Icon", web.Volume2Icon);
export const VolumeOffIcon = /* @__PURE__ */ withDesktopIcon("VolumeOffIcon", web.VolumeOffIcon);
export const VolumeXIcon = /* @__PURE__ */ withDesktopIcon("VolumeXIcon", web.VolumeXIcon);
export const WifiOffIcon = /* @__PURE__ */ withDesktopIcon("WifiOffIcon", web.WifiOffIcon);
export const WorkflowIcon = /* @__PURE__ */ withDesktopIcon("WorkflowIcon", web.WorkflowIcon);
export const WrapTextIcon = /* @__PURE__ */ withDesktopIcon("WrapTextIcon", web.WrapTextIcon);
export const WrenchIcon = /* @__PURE__ */ withDesktopIcon("WrenchIcon", web.WrenchIcon);
export const XIcon = /* @__PURE__ */ withDesktopIcon("XIcon", web.XIcon);
export const XCircleIcon = /* @__PURE__ */ withDesktopIcon("XCircleIcon", web.XCircleIcon);
export const ZapIcon = /* @__PURE__ */ withDesktopIcon("ZapIcon", web.ZapIcon);

export {
  ArchiveXIcon as ArchiveX,
  ArrowLeftIcon as ArrowLeft,
  ArrowRightIcon as ArrowRight,
  ArrowUpRightIcon as ArrowUpRight,
  BotIcon as Bot,
  BoxIcon as Box,
  CameraIcon as Camera,
  CheckIcon as Check,
  ChevronDownIcon as ChevronDown,
  ChevronLeftIcon as ChevronLeft,
  ChevronRightIcon as ChevronRight,
  CircleAlertIcon as CircleAlert,
  ExternalLinkIcon as ExternalLink,
  FileDiffIcon as FileDiff,
  FilesIcon as Files,
  FolderTreeIcon as FolderTree,
  GlobeIcon as Globe,
  Globe2Icon as Globe2,
  HistoryIcon as History,
  HomeIcon as Home,
  KeyboardIcon as Keyboard,
  Link2Icon as Link2,
  MaximizeIcon as Maximize,
  MessageCircleIcon as MessageCircle,
  MessagesSquareIcon as MessagesSquare,
  MinusIcon as Minus,
  MoreHorizontalIcon as MoreHorizontal,
  MoreVerticalIcon as MoreVertical,
  MousePointer2Icon as MousePointer2,
  MousePointerClickIcon as MousePointerClick,
  PictureInPicture2Icon as PictureInPicture2,
  PlayIcon as Play,
  PlusIcon as Plus,
  PowerIcon as Power,
  RadioTowerIcon as RadioTower,
  RotateCcwIcon as RotateCcw,
  SlidersHorizontalIcon as SlidersHorizontal,
  SmartphoneIcon as Smartphone,
  SquareIcon as Square,
  SquareSplitHorizontalIcon as SquareSplitHorizontal,
  SquareSplitVerticalIcon as SquareSplitVertical,
  TerminalSquareIcon as TerminalSquare,
  Trash2Icon as Trash2,
  TypeIcon as Type,
  Unlink2Icon as Unlink2,
  XIcon as X,
};
