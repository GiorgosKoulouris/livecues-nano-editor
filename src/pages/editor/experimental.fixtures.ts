/** Makes actions experimental for each test of a file: none may be so at present. */
import { afterEach, beforeEach } from 'vitest';
import { experimental, type GatedAction } from './experimental';

export function withExperimental(...actions: GatedAction[]) {
  const registry = experimental as Set<GatedAction>;
  let before: GatedAction[] = [];
  beforeEach(() => {
    before = [...registry];
    actions.forEach((action) => registry.add(action));
  });
  afterEach(() => {
    registry.clear();
    before.forEach((action) => registry.add(action));
  });
}
