export default function RCLDLogo({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <img src="/assets/logo.png" alt="RCLD Logo" className={className} style={{ objectFit: "contain", ...style }} />;
}
