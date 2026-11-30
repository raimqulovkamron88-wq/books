// Haqiqiy logotip — vektor (SVG), shuning uchun istalgan o'lchamda tiniq ko'rinadi.
// Shakl va ranglar o'zgarmagan: public/logo-mark.svg
export function LogoMark({ size = 36 }) {
  return (
    <img
      src="/logo-mark.svg"
      width={size}
      height={size}
      alt="Young Adults Team"
      style={{ display: 'block' }}
    />
  );
}

export default function Logo({ light = true }) {
  return (
    <span className="logo">
      <LogoMark size={44} />
      <span className="logo-text" style={{ color: light ? '#fff' : 'var(--text)' }}>
        young <b>adults</b>
        <small>team</small>
      </span>
    </span>
  );
}
