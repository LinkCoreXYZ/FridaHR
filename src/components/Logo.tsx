import { cx } from '@/lib/client';

export function LogoMark({ size = 46, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.svg"
      alt=""
      width={size}
      height={size}
      className={cx('logo-mark', className)}
      draggable={false}
    />
  );
}

export function Brand({
  theme = 'light',
  subtitle,
  large = false,
}: {
  theme?: 'light' | 'dark';
  subtitle?: string;
  large?: boolean;
}) {
  return (
    <div className={cx('brand', theme === 'dark' && 'brand-dark', large && 'brand-large')}>
      <LogoMark size={large ? 64 : 46} />
      <div className="brand-text">
        <span className="brand-name">
          Frida <em>HR</em>
        </span>
        {subtitle ? <span className="brand-sub">{subtitle}</span> : null}
      </div>
    </div>
  );
}
