import { useLayoutEffect, type ReactNode } from 'react'
import Attribution from '../system/Attribution'
import MenuBackdrop from './MenuBackdrop'
import './MenuFrame.css'
import './menuLayout.css'
import './menuSkin.css'

interface Props {
  menu: boolean
  children: ReactNode
}

export default function MenuFrame({ menu, children }: Props) {
  useLayoutEffect(() => {
    if (!menu) return
    document.documentElement.dataset.screen = 'menu'
    return () => {
      delete document.documentElement.dataset.screen
    }
  }, [menu])

  return (
    <div className={menu ? 'menu-frame is-menu' : 'menu-frame'}>
      {menu && <MenuBackdrop />}
      {children}
      {menu && (
        <footer className="app-attribution">
          <span><Attribution /></span>
        </footer>
      )}
    </div>
  )
}
