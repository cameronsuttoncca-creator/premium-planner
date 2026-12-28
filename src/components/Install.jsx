// Installing the app: the "new version is ready" notice and the Settings card.

import { useState } from 'react'
import { onApple } from '../lib/appInstall'
import { AddSquareIcon, ShareIcon } from './Icons'
import { Modal } from './Modal'
import { SettingsRow } from './SettingsCard'

/** Shows at the top of every page once a new version has downloaded. */
export function UpdateNotice({ app }) {
  if (!app.updateReady) return null
  return (
    <div className="notice update-notice" role="status" data-testid="update-notice">
      A new version of Premium Planner is ready.{' '}
      <button type="button" className="text-button" onClick={app.reload} disabled={app.switching}>
        {app.switching ? 'Reloading…' : 'Reload'}
      </button>
    </div>
  )
}

const address = () => new URL('./', window.location.href).href.replace(/[?#].*$/, '')

/**
 * Step 257: how to put the app on an iPhone's or iPad's home screen. Apple lets no app do that by itself, so
 * these are the taps. The copy on the home screen keeps its own data, apart from Safari's: sync brings yours over.
 */
function AppleSteps({ here, syncOn, onClose }) {
  const [copied, setCopied] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address())
      setCopied('Copied')
    } catch {
      setCopied('Press and hold the address to copy it')
    }
  }
  return (
    <Modal title="Add to iPhone or iPad" onClose={onClose} width={500} className="apple-add">
      <p className={`apple-first ${syncOn ? 'is-on' : ''}`} data-testid="apple-sync">
        {syncOn ? (
          <>
            <strong>Sync is on ✓</strong> The planner on your home screen starts empty. Sign in there and everything you have comes over.
          </>
        ) : (
          <>
            <strong>Turn on sync first.</strong> The planner on your home screen starts empty, even if you already use it in Safari. With “Sync across devices” on, everything you have comes over.
          </>
        )}
      </p>
      <ol className="apple-steps" data-testid="apple-steps">
        <li>
          {here ? (
            <span>
              Open this page in <strong>Safari</strong>, if you aren’t there already.
            </span>
          ) : (
            <span>
              On your iPhone or iPad, open this address in <strong>Safari</strong>:
              <span className="apple-address">
                <code>{address()}</code>
                <button type="button" className="text-button" onClick={copy}>
                  Copy
                </button>
              </span>
              <small role="status">{copied}</small>
            </span>
          )}
        </li>
        <li>
          <span>
            Tap <strong>Share</strong> <ShareIcon size={19} />
            <small>If you don’t see it, tap ••• beside the address first.</small>
          </span>
        </li>
        <li>
          <span>
            Scroll down and tap <strong>Add to Home Screen</strong>&nbsp;<AddSquareIcon size={19} />
            <small>It may be under More.</small>
          </span>
        </li>
        <li>
          <span>
            Leave <strong>Open as Web App</strong> on, if it’s there, and tap <strong>Add</strong>.
          </span>
        </li>
        <li>
          <span>
            Open <strong>Planner</strong> from your home screen. In Settings → Devices &amp; sync, turn on <strong>Sync across devices</strong> and sign in with the same Google account.
          </span>
        </li>
      </ol>
      <div className="modal-actions">
        <button type="button" className="button button-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  )
}

/** The rows in Settings that put the app on a device: an iPhone or iPad, and the one you are using. */
export function InstallCard({ app, syncOn = false }) {
  const [declined, setDeclined] = useState(false)
  const [steps, setSteps] = useState(false)
  const apple = onApple()

  const install = async () => {
    setDeclined(!(await app.install()))
  }

  return (
    <>
      {!(apple && app.installed) && (
        <SettingsRow
          title="Add to iPhone or iPad"
          id="apple-title"
          testId="apple-card"
          note={
            <>
              Puts <strong>Planner</strong> on the home screen; it opens full screen, like any other app.
            </>
          }
          control={
            <button type="button" className={`button button-small ${apple ? 'button-primary' : 'button-ghost'}`} onClick={() => setSteps(true)}>
              Show me how
            </button>
          }
        />
      )}
      {steps && <AppleSteps here={apple} syncOn={syncOn} onClose={() => setSteps(false)} />}
      {(!apple || app.installed) && (
        <SettingsRow
          title="Install on this device"
          id="install-title"
          testId="install-card"
          note={
            app.installed ? (
              <span data-testid="install-done">
                <strong>Installed ✓</strong> Open it from the <strong>Planner</strong> icon on your home screen. It works without internet.
                {apple ? (syncOn ? '' : ' Is it empty? Turn on “Sync across devices” above to bring everything over.') : ' On Android, press and hold the icon to add an expense, a task or a note.'}
              </span>
            ) : (
              <>
                Adds <strong>Planner</strong> to your home screen; it opens full screen and works offline.
                {declined && ' No problem: you can install it any time from here.'}
              </>
            )
          }
          control={
            !app.installed && app.canInstall ? (
              <button type="button" className="button button-primary button-small" onClick={install}>
                Install app
              </button>
            ) : null
          }
        >
          {!app.installed && !app.canInstall && (
            <div data-testid="install-steps" className="setting-steps">
              <p>
                <strong>Android phone:</strong> open this page in <strong>Chrome</strong>, tap the <strong>⋮</strong> menu at the
                top right, then <strong>Add to home screen</strong> → <strong>Install</strong>.
              </p>
              <p className="muted">On a computer, Chrome and Edge show an install icon at the right end of the address bar.</p>
            </div>
          )}
        </SettingsRow>
      )}
    </>
  )
}
