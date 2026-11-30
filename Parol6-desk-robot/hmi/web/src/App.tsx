import { useEffect } from 'react'
import { TabBar } from './components/TabBar'
import { StatusFooter } from './components/StatusFooter'
import { Toasts } from './components/Toasts'
import { OperateView } from './views/OperateView'
import { PosesView } from './views/PosesView'
import { LogView } from './views/LogView'
import { SettingsView } from './views/SettingsView'
import { useUi } from './store/ui'
import './jog/jogSingleton'

export default function App() {
  const tab = useUi((s) => s.tab)
  const scale = useUi((s) => s.uiScale)
  useEffect(() => {
    document.documentElement.style.setProperty('--scale', String(scale))
  }, [scale])
  return (
    <div className="app">
      <TabBar />
      <main className="main">
        {tab === 'operate' && <OperateView />}
        {tab === 'poses' && <PosesView />}
        {tab === 'log' && <LogView />}
        {tab === 'settings' && <SettingsView />}
      </main>
      <StatusFooter />
      <Toasts />
    </div>
  )
}
