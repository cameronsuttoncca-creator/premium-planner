// Step 121: a safety net around each page. If something unexpected goes wrong while a page is
// drawn, only that page shows a short message with Reload; the sidebar, tab bar and your data are
// untouched. Changing page (the parent gives each page its own key) starts fresh.
import { Component } from "react";
import { bigStore } from "../lib/bigStore";
import { todayKey } from "../lib/dates";
import { downloadFile } from "../lib/download";
import { STORAGE_KEY } from "../lib/storage";

export class PageSafety extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    // Kept in the browser's console for troubleshooting; nothing is sent anywhere.
    console.error("A page hit a problem:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section
        className="view page-safety"
        role="alert"
        data-testid="page-safety"
      >
        <h2>This page hit a problem</h2>
        <p>
          Your data is safe, and the rest of the app still works. Reloading
          usually fixes it.
        </p>
        <div className="page-safety-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
          {this.props.onHome && (
            <button
              type="button"
              className="button button-ghost"
              onClick={this.props.onHome}
            >
              Go to the Dashboard
            </button>
          )}
        </div>
      </section>
    );
  }
}

/** Step 216: the same net around a form or window that opens over the page. `onClose` closes it. */
export class PopupSafety extends PageSafety {
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="popup-safety" role="alert" data-testid="popup-safety">
        <p>
          <b>This window hit a problem.</b> Your saved data is safe, but what you
          were typing here wasn’t saved.
        </p>
        <div className="page-safety-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              this.props.onClose();
              this.setState({ failed: false });
            }}
          >
            Close
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}

/** Step 230: a small extra on a page. If it hits a problem it's left out, and the rest of the page stays. */
export class ExtraSafety extends PageSafety {
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Step 216: the last net, around the whole app, so a problem in the menus never leaves an empty screen. */
export class AppSafety extends PageSafety {
  render() {
    if (!this.state.failed) return this.props.children;
    const saved = bigStore.getItem(STORAGE_KEY);
    return (
      <main
        className="view page-safety"
        role="alert"
        data-testid="app-safety"
      >
        <h1>Premium Planner hit a problem</h1>
        <p>
          Your saved data is still here. Reloading usually fixes it. If this
          keeps coming back, download a backup first.
        </p>
        <div className="page-safety-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
          {saved && (
            <button
              type="button"
              className="button button-ghost"
              onClick={() =>
                downloadFile(
                  `premium-planner-backup-${todayKey()}.json`,
                  saved,
                )
              }
            >
              Download a backup
            </button>
          )}
        </div>
      </main>
    );
  }
}
