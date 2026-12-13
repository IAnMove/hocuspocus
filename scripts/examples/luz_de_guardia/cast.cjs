const { sprite } = require('./art.cjs')
const fs = require('node:fs')
for (const key of ['nilo', 'pipa', 'luma'])
  for (const pose of ['', '-react', '-look-up']) {
    const art = sprite(
      key,
      {
        t: pose ? 1 : 0,
        u: 0.46,
        nod: pose === '-react' ? 1 : 0,
        bob: 1,
        blink: 0,
        look: key === 'nilo' ? 1 : -1,
        up: pose === '-look-up' ? 1 : 0,
        a: pose === '-react' ? 0.7 : 0,
        o: 0.8,
        shot: pose === '-react' ? 'rescue' : 'neutral',
        mood: 'calm',
      },
      960,
    )
    fs.writeFileSync(process.env.EP + '/' + key + pose + '.png', art.toBuffer('image/png'))
  }
