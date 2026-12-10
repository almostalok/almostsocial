export const starters = [
  { id:'shipping', label:'A lesson from shipping', topic:'One decision that made shipping my side project easier' },
  { id:'workflow', label:'A workflow worth sharing', topic:'How I keep a source trail for technical writing' },
  { id:'progress', label:'A build-in-public update', topic:'What changed in my project this week and what I learned' },
] as const;

export function findStarter(id: string | null | undefined) {
  return starters.find(starter => starter.id === id);
}
