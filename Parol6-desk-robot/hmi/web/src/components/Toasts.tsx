import { useRobot } from '../store/robot'

export function Toasts() {
  const toasts = useRobot((s) => s.toasts)
  const dismiss = useRobot((s) => s.dismissToast)
  if (!toasts.length) return null
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={'toast ' + t.level} onClick={() => dismiss(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  )
}
