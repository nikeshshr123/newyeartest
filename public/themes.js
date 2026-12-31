/* Themes shared by the site and the admin panel.
 * To add your own, copy one block, give it a new key, and change the colours. */
window.THEMES = {
  twilight: {
    name: 'Twilight Garden',
    sky: ['#2a2360', '#7a4c9c', '#d9829f', '#f6b79a'],
    glow: 'rgba(255,214,190,.55)',
    mountains: ['#6a4f8f', '#3c2a63'],
    ground: ['#2c2a5c', '#141433'],
    stem: '#1f5a5c',
    accent: '#ffc2dc',
    card: '#121a3f',
    flowers: [
      { t: 'cosmos', a: '#ff86c3', b: '#ffe0ef', c: '#ffd04a' },
      { t: 'cosmos', a: '#ffb3d6', b: '#ffffff', c: '#ffbf3a' },
      { t: 'daisy', a: '#ffffff', b: '#fff2c9', c: '#ffc42e' },
      { t: 'gerbera', a: '#ffb21f', b: '#ffe27a', c: '#a8480c' },
      { t: 'dahlia', a: '#b3172b', b: '#e8475a', c: '#ffd04a' },
      { t: 'lily', a: '#ff9fb4', b: '#ffe3ea', c: '#ffdf70' },
      { t: 'gerbera', a: '#ff7d5a', b: '#ffc6a3', c: '#7a2a10' }
    ],
    butterflies: ['#4aa8ff', '#ff9b3d', '#ffffff', '#ff6fa8']
  },
  midnight: {
    name: 'Midnight Blue',
    sky: ['#050b24', '#0f2257', '#2c4d99', '#7fa4d9'],
    glow: 'rgba(170,205,255,.5)',
    mountains: ['#25407f', '#0d1b45'],
    ground: ['#0c1a44', '#040920'],
    stem: '#1c4d6b',
    accent: '#bcd6ff',
    card: '#0a1233',
    flowers: [
      { t: 'daisy', a: '#ffffff', b: '#dbe9ff', c: '#ffd45c' },
      { t: 'cosmos', a: '#8fb8ff', b: '#eef4ff', c: '#ffe08a' },
      { t: 'lily', a: '#c5b6ff', b: '#f3efff', c: '#fff0a8' },
      { t: 'gerbera', a: '#5c8dff', b: '#bcd3ff', c: '#122a6b' },
      { t: 'dahlia', a: '#3a4fcf', b: '#8ea0ff', c: '#ffe08a' },
      { t: 'cosmos', a: '#ffffff', b: '#cfe3ff', c: '#ffc94a' }
    ],
    butterflies: ['#9fd0ff', '#ffffff', '#c6b3ff']
  },
  sunset: {
    name: 'Golden Sunset',
    sky: ['#3a1c4f', '#a83d5e', '#f0804a', '#ffd27a'],
    glow: 'rgba(255,232,170,.65)',
    mountains: ['#8a3a55', '#4a1c3d'],
    ground: ['#3d1c3a', '#1c0d22'],
    stem: '#4d5a22',
    accent: '#ffd9a0',
    card: '#2a1230',
    flowers: [
      { t: 'gerbera', a: '#ff9a1f', b: '#ffe08a', c: '#7a2e08' },
      { t: 'dahlia', a: '#d1321f', b: '#ff7a4d', c: '#ffd45c' },
      { t: 'daisy', a: '#fff6dc', b: '#ffe6a3', c: '#e88a0c' },
      { t: 'cosmos', a: '#ff6f61', b: '#ffd0c2', c: '#ffd04a' },
      { t: 'lily', a: '#ffc23d', b: '#fff0bd', c: '#b84a0c' },
      { t: 'gerbera', a: '#ff5a7a', b: '#ffc0cb', c: '#7a1030' }
    ],
    butterflies: ['#ffb347', '#ffffff', '#ff6f61']
  },
  sakura: {
    name: 'Cherry Blossom',
    sky: ['#7a6bb5', '#c99ad6', '#f7bfd3', '#ffe8e0'],
    glow: 'rgba(255,255,255,.7)',
    mountains: ['#b58fc4', '#7d5a9c'],
    ground: ['#6a4f8c', '#3a2a5c'],
    stem: '#3f7a66',
    accent: '#ffe3ee',
    card: '#3a2452',
    flowers: [
      { t: 'cosmos', a: '#ffc4dd', b: '#ffffff', c: '#ffcc55' },
      { t: 'lily', a: '#ffd9e6', b: '#ffffff', c: '#ffd76a' },
      { t: 'daisy', a: '#ffffff', b: '#ffeef5', c: '#ffc23d' },
      { t: 'cosmos', a: '#ff9fc4', b: '#ffe6f0', c: '#ffd04a' },
      { t: 'dahlia', a: '#f07aa8', b: '#ffc4dd', c: '#fff0a8' },
      { t: 'gerbera', a: '#ffb8cf', b: '#fff0f5', c: '#c45a82' }
    ],
    butterflies: ['#ffffff', '#ff9fc4', '#c9a6ff']
  },
  emerald: {
    name: 'Emerald Night',
    sky: ['#03161c', '#0b3b40', '#1f7a6b', '#a6e3c0'],
    glow: 'rgba(190,255,220,.5)',
    mountains: ['#145a55', '#072b2e'],
    ground: ['#06282b', '#021214'],
    stem: '#2d7a4a',
    accent: '#c4ffe0',
    card: '#06262b',
    flowers: [
      { t: 'daisy', a: '#ffffff', b: '#e6fff2', c: '#ffd45c' },
      { t: 'gerbera', a: '#ffd23d', b: '#fff3b0', c: '#8a5a08' },
      { t: 'cosmos', a: '#7dffc2', b: '#eafff5', c: '#ffe08a' },
      { t: 'lily', a: '#fff6c9', b: '#ffffff', c: '#ffc23d' },
      { t: 'dahlia', a: '#2fbf8f', b: '#9ff0cf', c: '#fff0a8' },
      { t: 'cosmos', a: '#ffffff', b: '#c9ffe6', c: '#ffcc55' }
    ],
    butterflies: ['#7dffc2', '#ffffff', '#ffe08a']
  },
  rose: {
    name: 'Red Rose',
    sky: ['#1c0612', '#5c1233', '#b8324f', '#f59a8a'],
    glow: 'rgba(255,200,190,.55)',
    mountains: ['#6b1a3a', '#2e0a1c'],
    ground: ['#2b0a1c', '#12040c'],
    stem: '#2f5a3a',
    accent: '#ffc2cc',
    card: '#240a18',
    flowers: [
      { t: 'dahlia', a: '#c4122f', b: '#ff5a6e', c: '#ffd45c' },
      { t: 'dahlia', a: '#8a0c22', b: '#d4324a', c: '#ffc94a' },
      { t: 'cosmos', a: '#ff7a8a', b: '#ffe0e4', c: '#ffd04a' },
      { t: 'lily', a: '#ffffff', b: '#ffe6ea', c: '#ffc23d' },
      { t: 'gerbera', a: '#ff3d5a', b: '#ff9aa8', c: '#5c0a1a' },
      { t: 'daisy', a: '#ffe6ea', b: '#ffffff', c: '#ffb21f' }
    ],
    butterflies: ['#ffffff', '#ff7a8a', '#ffd45c']
  }
};
