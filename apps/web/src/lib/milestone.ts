// "First completed topic" flag. Install is offered only after it (PRD 2.12). Device-local, not personal data.
const KEY = "st.completedTopic";
const DISMISS = "st.installDismissed";

function read(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function write(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    /* private mode: the hint just does not appear */
  }
}

export const hasCompletedTopic = () => read(KEY);
export const installDismissed = () => read(DISMISS);
export const dismissInstall = () => write(DISMISS);

export function markTopicCompleted(): void {
  write(KEY);
  window.dispatchEvent(new Event("st-milestone"));
}
