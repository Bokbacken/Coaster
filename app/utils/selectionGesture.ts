export function createSelectionGesture(flush: () => void) {
  let active = false;
  let pending = false;
  return {
    begin() { active = true; },
    defer() {
      if (!active) return false;
      pending = true;
      return true;
    },
    end() {
      active = false;
      if (pending) {
        pending = false;
        flush();
      }
    },
  };
}
