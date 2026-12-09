import {
  Briefcase,
  Car,
  CreditCard,
  Droplets,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  PawPrint,
  Pill,
  Plane,
  Repeat,
  Shirt,
  ShoppingCart,
  Smartphone,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  home: Home,
  wifi: Wifi,
  zap: Zap,
  droplets: Droplets,
  smartphone: Smartphone,
  'shopping-cart': ShoppingCart,
  utensils: Utensils,
  car: Car,
  'gamepad-2': Gamepad2,
  pill: Pill,
  'heart-pulse': HeartPulse,
  'graduation-cap': GraduationCap,
  'paw-print': PawPrint,
  shirt: Shirt,
  plane: Plane,
  repeat: Repeat,
  gift: Gift,
  briefcase: Briefcase,
  laptop: Laptop,
  'trending-up': TrendingUp,
  wallet: Wallet,
  'credit-card': CreditCard,
  tag: Tag,
};

interface CategoryIconProps {
  name?: string | null;
  className?: string;
}

export function CategoryIcon({ name, className = 'h-4 w-4' }: CategoryIconProps) {
  const Icon = (name ? ICON_MAP[name] : undefined) ?? Tag;
  return <Icon className={className} aria-hidden="true" />;
}
