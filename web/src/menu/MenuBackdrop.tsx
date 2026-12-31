import './MenuBackdrop.css'

const PICTURES = ['swamp', 'island', 'forest'] as const

export default function MenuBackdrop() {
  return (
    <div className="menu-backdrop" aria-hidden="true">
      {PICTURES.map((name) => (
        <span key={name} className={`menu-backdrop-art is-${name}`} style={{ backgroundImage: `url("/showcase/${name}.jpg")` }} />
      ))}
      <span className="menu-backdrop-veil" />
    </div>
  )
}
