export type CharacterAnimationAction = 'idle' | 'walk' | 'attack' | 'hit' | 'skip_turn' | 'death' | 'skill1' | 'skill2';

/** Each entry is a sequence of clip candidates, in playback order. */
export const CHARACTER_ANIMATIONS = {
    idle: [['idle']],
    walk: [['walk', 'run', 'idle_run', 'run_idle', 'idle_walk', 'walk_idle']],
    attack: [['attack_ready'], ['attack']],
    hit: [['target']],
    skip_turn: [['knockback']],
    death: [['knockback']],
    skill1: [['s_attack_ready'], ['s_attack']],
    skill2: [['s_2attack_ready', 's2_attack_ready'], ['s2_attack']],
} as const satisfies Record<CharacterAnimationAction, readonly (readonly string[])[]>;

/** Missing preparation clips may be skipped, but never substitute the main action. */
export function resolveCharacterAnimation(action: CharacterAnimationAction, has: (name: string) => boolean): string[] {
    const stages = CHARACTER_ANIMATIONS[action];
    const clips = stages.map(stage => stage.find(name => has(name)));
    if (!clips[clips.length - 1]) return [];
    return clips.filter((name): name is NonNullable<typeof name> => name !== undefined);
}
