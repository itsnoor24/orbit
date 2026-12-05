export function Failure({ message, onBack }: { message: string; onBack?: () => void }) {
  return (
    <div className="failure" role="alert">
      <div>
        <p className="eyebrow">orbit</p>
        <h1>Paused</h1>
        <p className="sub">{message}</p>
        <div className="failure-actions">
          {onBack && <button type="button" onClick={onBack}>Back to onboarding</button>}
          <button type="button" onClick={() => window.location.reload()}>Reload Orbit</button>
        </div>
      </div>
    </div>
  )
}
