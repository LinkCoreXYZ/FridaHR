import { avatarColors, initials } from '@/lib/format';
import { cx } from '@/lib/client';

export function Avatar({
  name,
  seed,
  size = 'md',
  className,
}: {
  name: string;
  seed?: string | number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const colors = avatarColors(seed ?? name);
  return (
    <span
      className={cx('avatar', `avatar-${size}`, className)}
      style={{ backgroundColor: colors.background, color: colors.color }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
