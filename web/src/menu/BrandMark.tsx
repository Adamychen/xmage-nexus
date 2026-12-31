import './BrandMark.css'

export function BrandCircle({ className = '' }: { className?: string }) {
  return (
    <svg className={['brand-circle', className].filter(Boolean).join(' ')} viewBox="0 0 900 900" fill="none" stroke="currentColor" strokeMiterlimit={8} aria-hidden="true">
      <circle cx="450" cy="448" r="425" strokeWidth="18" />
      <path d="M172 158 368 240 450 345 532 240 730 158 645 320 539 449 645 576 728 738 532 655 450 553 368 655 175 738 257 576 361 449 257 320Z" strokeWidth="22" />
      <path d="M343 268 250 228 288 304 409 449 288 592 250 665 343 627M557 268 652 228 612 304 491 449 612 592 652 665 557 627" strokeWidth="18" />
    </svg>
  )
}

export function BrandName() {
  return (
    <span className="brand-name">
      <span className="brand-name-silver">XMage</span> <span className="brand-name-gold">Nexus</span>
    </span>
  )
}
