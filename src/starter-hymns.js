import { normalizeSong } from './songs.js'

const COLLECTION = 'VerseLuma Starter Hymnal'
const text = lines => lines.join('\n')
const hymn = details => normalizeSong({
  ...details,
  id: 'starter-hymn-' + details.id,
  collection: COLLECTION,
  publicDomain: true,
  builtIn: true,
  updatedAt: 'starter-1'
})
const original = (id, title, lines) => hymn({ id, title, author: 'VerseLuma', year: '2026', source: 'VerseLuma original hymn, CC0', lyrics: text(lines) })

export const STARTER_HYMNS = [
  hymn({
    id: 'amazing-grace',
    title: 'Amazing Grace',
    author: 'John Newton',
    year: '1779',
    source: 'Olney Hymns, 1779',
    lyrics: text([
      'Verse 1',
      'Amazing grace! How sweet the sound',
      'That saved a wretch like me!',
      'I once was lost, but now am found;',
      'Was blind, but now I see.',
      '',
      'Verse 2',
      "'Twas grace that taught my heart to fear,",
      'And grace my fears relieved;',
      'How precious did that grace appear',
      'The hour I first believed!',
      '',
      'Verse 3',
      'Through many dangers, toils and snares,',
      'I have already come;',
      "'Tis grace hath brought me safe thus far,",
      'And grace will lead me home.',
      '',
      'Verse 4',
      'The Lord has promised good to me,',
      'His word my hope secures;',
      'He will my shield and portion be,',
      'As long as life endures.'
    ])
  }),
  hymn({
    id: 'holy-holy-holy',
    title: 'Holy, Holy, Holy',
    author: 'Reginald Heber',
    year: '1826',
    source: 'A Selection of Psalms and Hymns, 1826',
    lyrics: text([
      'Verse 1',
      'Holy, holy, holy! Lord God Almighty!',
      'Early in the morning our song shall rise to Thee;',
      'Holy, holy, holy! Merciful and mighty!',
      'God in three Persons, blessed Trinity!',
      '',
      'Verse 2',
      'Holy, holy, holy! All the saints adore Thee,',
      'Casting down their golden crowns around the glassy sea;',
      'Cherubim and seraphim falling down before Thee,',
      'Which wert, and art, and evermore shalt be.',
      '',
      'Verse 3',
      'Holy, holy, holy! Though the darkness hide Thee,',
      'Though the eye of sinful man Thy glory may not see,',
      'Only Thou art holy; there is none beside Thee,',
      'Perfect in power, in love, and purity.',
      '',
      'Verse 4',
      'Holy, holy, holy! Lord God Almighty!',
      'All Thy works shall praise Thy name, in earth, and sky, and sea;',
      'Holy, holy, holy! Merciful and mighty!',
      'God in three Persons, blessed Trinity!'
    ])
  }),
  original('faithful-morning', 'Faithful Through the Morning', [
    'Verse 1', 'Faithful through the morning, faithful through the night,', 'You have walked beside us, You have been our light.', 'Every breath a mercy, every step Your care,', 'God of every season, You are always there.', '',
    'Chorus', 'We will sing Your goodness, we will speak Your name,', 'Yesterday and always, You remain the same.', '',
    'Verse 2', 'When the road is hidden and the answers wait,', 'Still Your love surrounds us, still Your word is great.', '', 'Chorus'
  ]),
  original('light-upon-our-path', 'Light Upon Our Path', [
    'Verse 1', 'Your word is a lantern when shadows draw near,', 'A promise that steadies the heart against fear.', 'Lead us in wisdom, in mercy and truth;', 'Make us Your people, restored and renewed.', '',
    'Chorus', 'Light upon our path, hope within our song,', 'Guide us by Your Spirit and keep our footsteps strong.', '',
    'Verse 2', 'Teach us to listen, to serve and obey,', 'To carry Your kindness wherever we stay.', '', 'Chorus'
  ]),
  original('gathered-in-your-name', 'Gathered in Your Name', [
    'Verse 1', 'Gathered in Your name, we come with open hands,', 'Many lives together, one family that stands.', 'Here the weak find courage, here the weary rest;', 'In the love of Jesus every heart is blessed.', '',
    'Chorus', 'Make us one, Lord, make us one,', 'Till Your work of grace in us is done.', '',
    'Verse 2', 'Send us from this place with compassion as our song,', 'Serving every neighbour, lifting those brought low.', '', 'Chorus'
  ]),
  original('mercy-like-a-river', 'Mercy Like a River', [
    'Verse 1', 'Mercy like a river reaches where we are,', 'Flowing through our failure, healing every scar.', 'Nothing we can offer earns the gift You give;', 'By Your loving kindness, teach our hearts to live.', '',
    'Chorus', 'Mercy like a river, grace that has no end,', 'Draw us to the Saviour, Jesus Christ our friend.', '',
    'Verse 2', 'Let the same compassion overflow through us,', 'Hands that serve the broken, hearts that learn to trust.', '', 'Chorus'
  ]),
  original('anchor-of-our-souls', 'Anchor of Our Souls', [
    'Verse 1', 'When the waves are rising and the winds are strong,', 'You remain our refuge, You become our song.', 'Though the night is restless and the shore unseen,', 'Christ, our steady anchor, holds us in Your peace.', '',
    'Chorus', 'Anchor of our souls, faithful through the storm,', 'In Your mighty keeping we are held secure.', '',
    'Verse 2', 'Hope is set before us, firm beyond the veil,', 'Love has gone ahead of us; Your promise cannot fail.', '', 'Chorus'
  ]),
  original('lift-our-hearts', 'We Lift Our Hearts Together', [
    'Verse 1', 'We lift our hearts together, we raise a grateful sound,', 'For every sign of goodness Your faithful hands have shown.', 'From homes and many journeys, from joy and sorrow too,', 'We bring our lives before You and make our worship true.', '',
    'Chorus', 'Receive our praise, receive our prayer,', 'Shape us by Your love and meet Your people here.', '',
    'Verse 2', 'Give strength to every servant and peace to every home,', 'And make this congregation a place where all belong.', '', 'Chorus'
  ]),
  original('your-word-will-stand', 'Your Word Will Stand Forever', [
    'Verse 1', 'Generations rise and fade, but every word You speak remains,', 'Truth that wakes the sleeping heart and hope that breaks the chain.', 'Build our lives upon the rock no passing age can move;', 'Form in us obedient hearts and fill our hands with love.', '',
    'Chorus', 'Your word will stand forever, Your promise will endure,', 'The voice that formed creation will keep our footsteps sure.', '',
    'Verse 2', 'Give us courage to believe and patience to obey,', 'Till the light of Christ is seen in everything we say.', '', 'Chorus'
  ]),
  original('send-us-out-in-grace', 'Send Us Out in Grace', [
    'Verse 1', 'We have heard the word of mercy, we have shared the bread of peace,', 'Now You call us to the streets where lonely voices speak.', 'Make our homes a place of welcome, make our work an offering;', 'Let the kindness of the Saviour shape the hope that we will bring.', '',
    'Chorus', 'Send us out in grace, send us out in power,', 'Let us love our neighbours in each ordinary hour.', '',
    'Verse 2', 'Where there is division, teach us how to reconcile,', 'Where a burden bends a shoulder, let us walk another mile.', '', 'Chorus'
  ])
]

export function mergeStarterHymns(songs) {
  const existing = Array.isArray(songs) ? songs.map(normalizeSong) : []
  const ids = new Set(existing.map(song => song.id))
  return [...existing, ...STARTER_HYMNS.filter(song => !ids.has(song.id))]
}
