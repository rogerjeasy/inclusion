import {
  Activity,
  ArrowRight,
  BellRing,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  ClipboardList,
  Cloud,
  Code,
  DoorOpen,
  FileText,
  Footprints,
  Globe,
  HeartHandshake,
  Info,
  Languages,
  Link,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Monitor,
  Moon,
  Plane,
  Quote,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  Sun,
  Users,
  FlaskConical,
  Check,
  X,
  Columns3,
  Bookmark,
  BookOpen,
  MessageCircleQuestion,
  ListChecks,
  Filter,
  House,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  CircleUserRound,
  History,
  WifiOff,
  KeyRound,
  Trash2,
  Fingerprint,
  Database,
  Route,
  TrendingUp,
  Eye,
  EyeOff,
  ArrowLeft,
  MessageSquareText,
  CloudUpload,
  Files,
  Plus,
  Signpost,
  Phone,
  Thermometer,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../lib/utils';

/** Lucide icons by the names screens use. Decorative: the text next to them carries the meaning. */
const LUCIDE = {
  activity: Activity,
  alert: CircleAlert,
  'arrow-right': ArrowRight,
  bell: BellRing,
  calendar: CalendarDays,
  check: Check,
  'chevron-down': ChevronDown,
  'circle-check': CircleCheck,
  'circle-dashed': CircleDashed,
  checklist: ClipboardList,
  cloud: Cloud,
  code: Code,
  device: Smartphone,
  door: DoorOpen,
  file: FileText,
  flask: FlaskConical,
  footprints: Footprints,
  globe: Globe,
  heart: HeartHandshake,
  info: Info,
  languages: Languages,
  link: Link,
  lock: Lock,
  mail: Mail,
  'map-pin': MapPin,
  menu: Menu,
  monitor: Monitor,
  moon: Moon,
  people: Users,
  plane: Plane,
  quote: Quote,
  restart: RotateCcw,
  search: Search,
  shield: ShieldCheck,
  'sign-out': LogOut,
  x: X,
  columns: Columns3,
  bookmark: Bookmark,
  book: BookOpen,
  ask: MessageCircleQuestion,
  interview: ListChecks,
  filter: Filter,
  sparkles: Sparkles,
  stethoscope: Stethoscope,
  sun: Sun,
  home: House,
  dashboard: LayoutDashboard,
  'panel-close': PanelLeftClose,
  'panel-open': PanelLeftOpen,
  'chevron-right': ChevronRight,
  user: CircleUserRound,
  history: History,
  'wifi-off': WifiOff,
  key: KeyRound,
  trash: Trash2,
  fingerprint: Fingerprint,
  database: Database,
  route: Route,
  trend: TrendingUp,
  eye: Eye,
  'eye-off': EyeOff,
  'arrow-left': ArrowLeft,
  sms: MessageSquareText,
  upload: CloudUpload,
  files: Files,
  plus: Plus,
  signpost: Signpost,
  phone: Phone,
  thermometer: Thermometer,
} satisfies Record<string, LucideIcon>;

/** Sign-in provider marks, drawn to each provider's brand guidelines (their colours are part of the mark). */
const BRAND = {
  google: (
    <>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </>
  ),
  apple: (
    <path
      fill="currentColor"
      d="M16.37 12.6c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.77-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.24-.02 2.02-1.12 2.77-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.41-3.66zM14.1 5.86c.63-.77 1.06-1.83.94-2.89-.91.04-2.01.61-2.66 1.37-.58.67-1.1 1.75-.96 2.79 1.01.08 2.05-.52 2.68-1.27z"
    />
  ),
};

export type IconName = keyof typeof LUCIDE | keyof typeof BRAND;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  const classes = cn('icon', className);
  if (name in BRAND) {
    return (
      <svg className={classes} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {BRAND[name as keyof typeof BRAND]}
      </svg>
    );
  }
  const Lucide = LUCIDE[name as keyof typeof LUCIDE];
  return <Lucide className={classes} aria-hidden="true" focusable="false" strokeWidth={2} />;
}
