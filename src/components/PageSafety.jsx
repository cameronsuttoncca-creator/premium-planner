// Step 121: a safety net around each page. If something unexpected goes wrong while a page is
// drawn, only that page shows a short message with Reload; the sidebar, tab bar and your data are
// untouched. Changing page (the parent gives each page its own key) starts fresh.
import { Component } from "react";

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
