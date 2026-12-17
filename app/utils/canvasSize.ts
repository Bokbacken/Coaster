export const DESIGN_SIZE = 600;
export const WORKSPACE_MARGIN = 100;
export const WORKSPACE_SIZE = DESIGN_SIZE + 2 * WORKSPACE_MARGIN;

export function sceneToWorkspace(point: { x: number; y: number }) {
  return { x: point.x + WORKSPACE_MARGIN, y: point.y + WORKSPACE_MARGIN };
}
