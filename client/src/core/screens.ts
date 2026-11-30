/** Screen ids used by the router, the nav bar and body[data-screen] CSS hooks. */
export type ScreenId =
  | 'home' // world map of chapters
  | 'chapter' // Candy-Crush style level path of one chapter
  | 'level' // runs one mini-game (or boss) level
  | 'games' // "Kho trò chơi": try every mini-game type
  | 'leaderboard'
  | 'badges'
  | 'group'
  | 'avatar' // "Tạo nhân vật": character builder
  | 'share' // "Chia sẻ tình huống thực tế" form
  | 'quiz-join' // live Kahoot-style quiz: join by PIN and play
  | 'quiz-host' // live quiz: host "big screen" (editor+)
  | 'quiz-edit'; // author/edit a quiz (editor+), Kahoot-style

/** Which Phaser scene renders behind a screen. */
export type SceneKey = 'Map' | 'BossFight';
