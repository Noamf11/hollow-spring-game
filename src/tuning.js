// tuning.js: every number that decides how the game FEELS lives here.
// Change a value, reload the page, and feel the difference.
//
// Units: meters, seconds, meters per second. 1 unit in the 3D world = 1 meter.

export const TUNING = {
  player: {
    radius: 0.3,          // the player is a capsule (a pill shape) this thick
    height: 1.75,         // standing height of the capsule
    eyeHeight: 1.62,      // camera height above the feet
    crouchHeight: 1.0,
    crouchEye: 0.88,
    crouchTime: 0.17,     // seconds to crouch down; the body eases in and out of it (no hard start or stop)
    standTime: 0.22,      // seconds to stand back up (a little slower: you push yourself up)

    walkSpeed: 3.3,
    sprintSpeed: 5.8,
    crouchSpeed: 1.7,
    groundAccel: 48,      // how quickly you reach full speed on the ground
    groundFriction: 11,   // how quickly you stop when you let go of the keys
    stopSpeed: 1.2,       // friction never works on less speed than this, so the last bit of a stop
                          // is crisp instead of a long slow creep
    airAccel: 14,         // steering while in the air (lower = more commitment to a jump)
    airSteer: 0.8,        // in the air you can steer up to this share of your ground speed
                          // (or keep your take-off speed, if that was faster)
    edgeSlip: 0.9,        // m/s you slide off a corner too small to stand on

    // Real gravity is 9.81 m/s². Games almost always use about twice that, because a
    // jump under real gravity feels slow and floaty when you watch it through a camera.
    gravity: 21,
    fallGravity: 1.18,    // gravity is this much stronger on the way down: a jump rises softly
                          // and lands crisply, which reads as "weight" instead of "floaty"
    jumpHeight: 1.15,     // how high the feet rise in a full jump
    jumpCutoff: 0.45,     // letting go of Space early keeps this fraction of upward speed
    coyoteTime: 0.12,     // you can still jump this long after walking off a ledge
    jumpBuffer: 0.13,     // pressing jump this early before landing still counts
    maxFallSpeed: 38,
    landSoft: 1.5,        // landing at this speed (m/s) or slower has impact 0...
    landHard: 14.5,       // ...and at this speed impact 1 (a full jump lands at about 0.45,
                          // the 5 m drop from the gallery at 1)
    landSoundSpeed: 2.2,  // faster than this a landing is a thud with a camera dip; slower, a footstep

    stepHeight: 0.38,     // ledges up to this height are walked up automatically
    slopeLimitY: 0.62,    // surfaces steeper than this (normal.y below it) are not "ground"

    mantleReach: 2.15,    // highest ledge (above the feet) you can pull yourself onto
    mantleMin: 0.45,
    ladderSpeed: 1.5,     // m/s up or down a ladder (Shift: half as fast again)
    ladderTop: 0.9,       // at a ladder's head, the floor this far above the feet is climbed onto
    mantleTime: 0.42,     // seconds a ledge climb takes...
    mantleTimeLow: 0.75,  // ...times this for the lowest ledge...
    mantleTimeHigh: 1.15, // ...and this for the highest (a high pull-up takes longer)
    vaultTimeK: 1.15,     // a vault over a railing takes this much longer (you swing over it)
    swimClimbTimeK: 1.1,  // climbing out of water takes this much longer (wet, heavy)
    climbExitSpeed: 1.2,  // forward speed you keep after a climb, so you flow on instead of stopping dead
    grabMaxFall: 10,      // falling faster than this (m/s), your hands cannot catch a ledge
    climbLeanBack: 0.12,  // a climb may start up to this far back from the wall (m), so the body
                          // does not graze a lip or moulding under the edge on its way up
    vaultDrop: 0.6,       // a railing can be vaulted if the floor behind it is at most this far below

    swimSpeed: 2.7,
    swimSprint: 3.9,
    swimAccel: 9,
    swimDrag: 2.6,
    buoyancy: 5.5,        // gentle push toward the surface when you do nothing
    wadeSlowdown: 0.55,   // walking speed factor in waist-deep water
    breath: 28,           // seconds of air under water
    breathRefill: 3.5,    // seconds to fill your lungs again at the surface
    swimChest: 1.3,       // water this deep (from the feet) lifts you off the floor: you swim
    floatEyes: 0.1,       // floating at rest, the eyes stay this far above the water
    plungeDrag: 0.9,      // water brakes a fast fall hard (a dive from high up stops within ~2 m)
    swimRippleStride: 1.1, // metres swum at the surface between two little rings of ripples

    mouseSensitivity: 0.0022,
    fov: 74,
    sprintFov: 6,         // extra field of view while sprinting (gives a feeling of speed)
    headBob: 1.0,
    bobHeight: 0.024,     // how far the eyes dip on each footstep while walking
    bobSprint: 0.15,      // a sprint dips this much deeper (0.15 = 15 %); more felt bouncy
    bobSway: 0.015,       // side to side sway of the head between left and right foot
    bobPitch: 0.15,       // the view tips down by this share of the dip (radians per metre)
    strideWalk: 0.74,     // meters per footstep while walking...
    strideSprint: 1.05,   // ...and while sprinting (longer steps = slower rhythm per meter)
    landDip: 0.13,        // how far the camera sinks after the hardest landing, then springs back
    landDipCurve: 1.8,    // soft landings dip much less than hard ones (dip = landDip * impact^this)
    landSpring: 140,      // stiffness of that spring (higher = quicker, snappier recovery)
    landDamping: 0.8,     // 1 = comes back without overshooting; lower = bounces a little
    landDipMax: 0.25,     // the camera never sinks further than this (metres)
    strafeRoll: 1.1,      // degrees the view leans when you step sideways
  },

  interact: {
    reach: 2.6,           // how far away you can use things
    aimRadius: 0.42,      // how precisely you have to look at them
    throwSpeed: 9.5,
    carryDistance: 1.15,
  },

  flashlight: {
    intensity: 55,        // brightness at the very centre of the beam
    angle: 0.5,           // half-angle of the whole cone, spill included (radians, about 29 degrees)
    penumbra: 0.35,       // the outer part of the cone where the spill fades out
    // The beam's pattern (see flashlight.js), as parts of the cone's radius and of full brightness:
    core: 0.22,           // size of the hot core (it fades softly, there is no hard edge)
    halo: 0.24,           // the reflector's dimmer ring of light around the core
    spill: 0.07,          // the weak light at the edge of the cone
    fringe: 0xffd9a8,     // the halo and spill are a little warmer than the core
    haze: 0.4,            // how much the beam lights up the dusty air (1 = as bright as the surfaces)
    hazeAngle: 0.12,      // only the core lights the air (radians): a thin shaft, not a grey cone
    distance: 34,
    color: 0xffe4c2,      // warm white, like an old incandescent bulb
    lag: 13,              // how quickly the beam catches up when you turn (lower = lazier hand)
    shadowSize: 512,      // shadow map size in pixels
    // The helmet lamp in the drowned city's water (deep.js switches to it): the beam reaches about
    // 25 m before the water swallows it, falls off more gently than in air (the water scatters
    // light back into the beam), and its edge is softer. Same light, other numbers: no shader rebuilt.
    deep: { intensity: 46, distance: 42, decay: 1.25, angle: 0.48, penumbra: 0.75 },
  },

  water: {
    fillSeconds: 26,      // how long the great pool takes to fill
  },

  // The dive (docs/dive.md): the scuba kit, air, air stations, and how the body moves under water.
  // Rules: src/game/dive.js; the system in the game: src/play/dive.js; the body: src/player/motor.js.
  dive: {
    // ---- air: seconds of breathing, used faster the harder you work
    tank: 240,            // a full tank lasts this long breathing calmly (4 minutes)
    rateCalm: 1,          // air used per second, floating or drifting...
    rateSwim: 1.35,       // ...finning along...
    rateSprint: 2.2,      // ...finning hard (Shift)
    calmSpeed: 0.6,       // m/s: slower than this counts as calm
    panicMax: 3,          // a fright (a creature, src/play/dive.js scare()) multiplies the use, up to this
    panicDecay: 0.12,     // ...and calms down by this much per second
    refillSurface: 12,    // seconds to fill the tank from empty with the head in air (surface, pocket)
    refillStation: 5,     // ...at an air station
    stationReach: 2.2,    // m: this close to a station that is set up, it fills your tank
    low: 0.25,            // air share where the heartbeat starts and the computer turns amber
    alarm: 0.1,           // ...where the alarm beeps and the view starts to narrow
    lastBreath: 9,        // seconds you can hold the last breath once the tank is empty
    blackoutFade: 1.4,    // seconds the picture takes to go black
    blackoutHold: 1.2,    // seconds of black before you wake
    wakeFade: 2.2,        // seconds to fade back in at the air station
    setupTime: 1.6,       // seconds E is held to set up a station (the regulator, the valve, the float)
    // ---- the body under water: a diver lies flat, so the capsule is short (it fits through
    // windows and under the rim of a bell) and the head stays where it is while it turns
    trimDepth: 0.35,      // eyes this deep under water: the body turns flat...
    trimUp: 0.15,         // ...and upright again with the eyes this close to the surface
    trimHeight: 0.95,     // m: the flat body's height (a capsule; its feet are the fins)
    trimEye: 0.7,         // m: the eyes above its lowest point
    trimTime: 0.45,       // seconds to turn flat or upright
    buoyFull: 1.2,        // eyes shallower than this: the water lifts you toward the surface...
    buoyNone: 3.0,        // ...and deeper than this you hang, nearly weightless (a diver's trim)
    drift: -0.04,         // m/s²: deep down, a very slow sink
    glideDrag: 1.4,       // under water, not finning, you glide (lower than swimDrag at the surface)
    strokeRate: 1.05,     // fin kicks a second, finning...
    strokeSprint: 1.6,    // ...and finning hard
    strokePulse: 0.45,    // share of the push that comes and goes with each kick
    // ---- the helmet lamp (the same real light as the hand torch: the number of lights never changes)
    lamp: {
      intensity: 70,
      angle: 0.42,        // half-angle of the cone (radians)
      penumbra: 0.55,
      distance: 26,
      haze: 3.2,          // the beam in the silt (post.js light shafts); 0.4 in air
      hazeAngle: 0.2,
      lag: 22,            // the lamp is on the head: it follows the view almost at once
    },
    siltNear: 1.2,        // m: a fin kick this close above the floor stirs up silt
    bubbleEvery: 4.2,     // seconds of one breath (in, out); faster when working or afraid
  },

  // Carrying, throwing and touching things (src/play/play.js)
  play: {
    carryFollow: 22,      // how quickly a carried thing catches up with the hands (higher = stiffer)
    carryDrop: 0.22,      // the hands are this far below the line of sight (m)
    snagDistance: 1.6,    // a carried thing stuck this far behind the hands is let go (m)...
    snagClosing: 0.6,     // ...when it comes closer slower than this (m/s)...
    snagTime: 0.3,        // ...for this long (s) (physics engine only: it needs a moment to get going)
    liftFirst: 0.06,      // a thing picked up first rises this much straight up (m), then goes to the hands
    throwLift: 1.2,       // a throw also goes this much upward (m/s), as an arm swings up
    keepSpeed: 0.6,       // share of your own walking speed a thrown or dropped thing keeps
    touchEye: 0.65,       // a token this close to the eyes is taken (m)
    touchBody: 0.35,      // ...or this close to the body's surface (m)
  },

  // Balls and other round things (src/play/bodies.js): the defaults; each thing can override them
  bodies: {
    radius: 0.2,
    bounce: 0.6,          // share of the speed into a surface that comes back out (0 = clay, 1 = superball)
    friction: 0.35,       // how much sideways speed a bounce eats
    roll: 0.6,            // how quickly rolling slows down on the floor (per second)
    airDrag: 0.05,        // how quickly air slows it (a beach ball is high, a stone low)
    density: 0.1,         // compared with water: below 1 floats, above 1 sinks
    gravity: 14,          // lighter than the player's (player.gravity): things fly in long, readable arcs
    kickPush: 1.25,       // walking into a ball passes on this share of your speed
    kickLift: 0.35,       // ...and pops it up this share of your speed (light balls more)
  },

  // Baked light (lightmaps, see src/world/kit/lightmapUV.js and tools/bake/). Not a feel number
  // like the others, but one the whole look hangs on, and the game and the bake tool must agree
  // on it. Changing any of these moves every chart: rebake every zone afterwards.
  lightmap: {
    density: 10,          // lightmap pixels per metre of surface (10 = a 10 cm pixel)
    size: 2048,           // pages are this many pixels square
    pad: 2,               // margin round every chart, in pixels (keeps neighbours' light apart)
    angle: 60,            // a chart takes in triangles that turn at most this far (degrees)
    mergeArea: 1.0,       // a repeated piece with at least this much surface (m²) is drawn merged
                          // with the rest instead of as an instance, so it gets its own baked light
  },

  // [systems] The helper robot (src/game/robot.js rules, src/actors/robot.js figure)
  helper: {
    follow: 2.0,          // metres it keeps from you while following
    slack: 0.7,           // it sets off again once it is this much further away than that
    hover: 1.2,           // height above your feet while following (about your chest)
    speed: 3.6,           // m/s flying
    catchUp: 7.5,         // m/s when far behind
    accel: 7,             // m/s per second
    passageSpeed: 1.1,    // m/s inside a vent or a low gap
    minAboveFloor: 0.28,  // lowest it flies over a floor (its own radius and a little)
    aboveWater: 0.45,     // it keeps this far above water (it does not swim)
    lose: 24,             // further from you than this, or out of sight for lostTime: it hops back to you
    lostTime: 4,
    sendRange: 16,        // how far away a grille or switch can be to send it there (m)
    aimRadius: 0.55,      // how close to the middle of the screen it must be to be chosen (m at the thing)
    workTime: 1.6,        // seconds at a switch or at the far end of a vent
    size: { w: 0.3, h: 0.34 },   // its width and height with the propeller folded (it fits gaps this big)
    personalSpace: 1.1,   // it keeps out of the space right in front of your face
    tickStride: 0.45,     // metres flown between two clicks of its clockwork
  },
  // [/systems]
  // [coop] Playing together (src/net/): how often you tell the others where you are, and how
  // the others' figures are smoothed. Small groups exploring together, not a race.
  coop: {
    sendHz: 10,           // position updates sent per second while you move (none while you stand)
    delay: 0.12,          // others are shown this far in the past, so there is always a next step to glide to
    extrapolate: 0.25,    // when updates stop coming, a figure keeps going at most this long, then waits
    snapDistance: 4,      // a jump further than this between two updates is a teleport: no gliding
    maxOthers: 8,         // figures drawn at once (the nearest ones); everyone is listed under Tab
    pingSeconds: 8,       // a marked spot (T) stays this long
    waveSeconds: 2.4,     // a wave (G) lasts this long
    waveEvery: 1.0,       // one wave per player per second at most...
    pingEvery: 1.5,       // ...and one marked spot per 1.5 s
    pingReach: 60,        // T marks the first surface within this distance where you look
  },
  // [/coop]

  // Kinds of ball that turn up in more than one place (the hall now, the water park later).
  balls: {
    beach: { bounce: 0.72, friction: 0.25, roll: 0.9, airDrag: 0.55, density: 0.06, gravity: 12 },   // big, light, floats high, drifts in the air
    rubber: { bounce: 0.82, friction: 0.3, roll: 0.35, airDrag: 0.03, density: 0.85 },               // small and lively, floats low
  },

  // Things that move by real physics: chairs, crates, bottles, planks, and the balls too
  // (src/physics/rigid.js for the engine, src/physics/dynamics.js for the player's part in it).
  physics: {
    gravity: 14,          // m/s², as for the balls above: lighter than the player's, for long readable arcs
    step: 1 / 60,         // the world moves in fixed steps of this many seconds, whatever the screen
                          // does; the picture blends the last two steps, so motion stays smooth
    maxSteps: 4,          // at most this many steps per frame: after a long stall the world goes
                          // on from where it was instead of racing to catch up
    maxAwake: 40,         // at most this many things move at once; the farthest are put to rest
    keepAwake: 4,         // ...but never one this close to the eyes (m)
    unparkDistance: 8,    // a thing put to rest far away moves on when you come this close (and there is room) (m)

    friction: 0.6,        // default grip of a thing (0 = ice, 1 = rubber on stone)
    restitution: 0.1,     // default bounce (0 = none; balls have their own)
    roomFriction: 0.6,    // grip of floors and walls
    airDrag: 0.02,        // how quickly air slows a thing (per second)
    spinDrag: 0.15,       // ...and its turning (a little: things do not spin forever)
    impactSpeed: 1.2,     // a sudden change of speed bigger than this (m/s) is a knock you hear
    impactGap: 0.09,      // seconds between two knocks of the same thing (a rattle, not a buzz)
    lostBelow: -40,       // a thing that falls below this height is put back where it started

    waterDensity: 1000,   // kg per cubic metre: what floats is lighter than this for its size
    floatCell: 0.14,      // spacing of the points that feel the water (m): finer = smoother, slower
    waterDrag: 1.2,       // how quickly water slows a thing fully under (per second), gently...
    waterDragQuad: 1.0,   // ...and much more when fast (the drag of pushing water aside; 1 = a box)
    addedMass: 0.5,       // a thing moving in water drags this share of the water it pushes aside along
    waterSpin: 2.5,       // ...and its turning
    surfaceDrag: 3.5,     // a floating thing loses its bobbing to the little waves it makes (per second)
    splashSpeed: 0.6,     // falling into water faster than this (m/s) makes a splash
    draft: 0.035,         // m/s: the faint air over the water that makes floating things wander
    rippleShove: 0.25,    // passing ripples push floating things outward this much

    playerMass: 70,       // kg: a chair flies out of your way, a crate gives way slowly
    solidMass: 10,        // kg: things at least this heavy are solid to walk into and to stand on
    tumbleSpin: 1.5,      // rad/s: a solid thing turning faster (falling over) is not solid while it falls
    pushSpeed: 1.6,       // m/s: the fastest you can shove a heavy thing (less the heavier it is)
    pushForce: 450,       // N: how hard you can lean into it
    pushBounce: 0.2,      // a light thing you walk into leaves a little faster than you walk
    leanTime: 1.1,        // s: walking into a heavy thing barely moves it; you lean in, and after
                          // this long you push with all you have (the push grows with the square
                          // of the time leaned, see src/physics/push.js)
    softDepth: 0.05,      // a light thing pinned against a wall lets your body sink this far into it (m)

    carryMass: 25,        // kg: heavier things cannot be picked up
    holdRate: 22,         // how quickly a carried thing closes the gap to the hands (per second)...
    carryHeavy: 0.04,     // ...this much slower per kg (a crate lags behind your hands, a bottle does not)
    holdSpeed: 14,        // a carried thing never moves faster than this (m/s)
    holdForce: 500,       // N: how hard your arms can push or pull what you carry
    holdTurn: 10,         // how quickly a carried thing turns with you (per second)
    holdSpin: 0.4,        // a carried ball turns slowly in the hands (radians per second)
    throwMass: 3.5,       // kg: anything heavier is thrown slower (speed x the root of throwMass / mass)
    throwSpin: 4,         // a thrown thing (not a ball) turns end over end this fast (radians per second)

    // Floating things (balls, the lifebuoy, planks, paper) turn slowly as they drift, each its
    // own way, as real flotsam does on still water.
    floatTurn: 0.07,      // rad/s: the most a float turns by itself
    floatTurnRate: 4,     // how quickly it takes up that turn (per second; the water's own drag
                          // on turning, waterSpin, holds it to about 60% of floatTurn)
    // A thing moving through the water leaves rings behind it (the pool's ripple grid).
    wakeStride: 0.3,      // m between two rings of a float pushed along (or bobbing hard)
    wakeSpeed: 0.12,      // m/s: slower than this it leaves no rings (the slow drift is silent)
    // Light flat things (paper, see src/physics/aero.js). The air works on them only while they
    // move; a page at rest costs nothing until the air round it moves faster than paperWake.
    paperWake: 1.2,       // m/s of air (wind or a passing body) that wakes a resting page
    paperSpin: 25,        // rad/s: the fastest a page tumbles (the air holds it back hard)
  },

  // The air you can see (src/engine/air.js): dust in a sunbeam swirls behind you, a page on the
  // floor lifts when you hurry past. Walking pushes "puffs" of air along.
  air: {
    stride: 0.55,         // m walked between two puffs of your body
    gap: 0.33,            // s: at least this long between two (so 12 puffs cover 4 s of walking)
    minSpeed: 0.4,        // m/s: standing still or shuffling stirs nothing
    bodyHeight: 1.0,      // m above the feet: where your body pushes most of the air
    radius: 0.85,         // m: how far round you the air is pushed
    carry: 0.55,          // the air moves at this share of your speed...
    swirl: 0.35,          // ...and rolls over this far (radians per m/s of your speed)
    settle: 0.7,          // s: stirred air slows down this quickly
    life: 4.0,            // s: after this a puff is gone and its dust drifts as before
    knockRadius: 0.35,    // m: a thing falling on the floor squeezes air out this far (plus its size)
    knockBurst: 1.4,      // m/s outward at the edge of that, for a hard knock
    dustWind: 1.0,        // the dust rides the wind at this share of its speed
  },
  // Things the air and a push move: the wind of each zone (src/engine/wind.js), cloth
  // (src/physics/cloth.js) and hanging things (src/physics/hanging.js). How to use them: docs/motion.md.
  motion: {
    // the air
    still: 0.06,          // m/s: the drift of a closed room's own air (warm air rising, cold sinking)
    gustAmount: 0.45,     // a gust adds (or a lull takes away) up to this share of a draft's speed
    gustRate: 0.16,       // ...coming and going about this many times a second (smooth, never a jolt)
    draftWander: 0.18,    // a draft's direction wanders across itself this much (0.18 = about 10°)
    draftSpread: 0.22,    // a draft widens by this many metres per metre it travels (a free jet, about 12°)
    gravity: 9.81,        // m/s²: the real one. A lamp on a 1 m cord swings once in 2 seconds; with the
                          // balls' lighter-feeling gravity (14) every pendulum would look hurried
    airDensity: 1.2,      // kg/m³

    // cloth (src/physics/cloth.js)
    clothNear: 8,         // m: cloth this close to the eyes (and in view) is simulated...
    clothFar: 9.5,        // ...and goes back to swaying in the shader beyond this (no flicker at one line)
    clothSim: { low: 1, medium: 3, high: 4, ultra: 8 },   // at most this many cloths simulated at once
    clothStep: 1 / 60,    // s: the cloth moves in fixed steps...
    clothMaxSteps: 2,     // ...at most this many a frame (after a stall it goes on, it does not race)
    clothIterations: 5,   // times the threads are pulled back to length each step (more = less stretch)
    clothDamping: 0.012,  // share of its speed a weight loses each step to the air and its own weave
    clothDrag: 1.1,       // drag of fabric met face-on (a flat plate: 1.1-1.3)
    clothSkin: 0.4,       // how much air moving along the cloth drags it along (per second)
    clothRipple: 0.25,    // the wind over a cloth is uneven by this share (a ripple running down it)
    clothThickness: 0.02, // m: how far from a body, floor or wall the cloth stays
    clothPushKeep: 0.85,  // of a push by a body, this share moves the cloth without making it swing
    clothSleep: 0.0008,   // m per step: a cloth whose every weight moves less than this...
    clothSleepTime: 1.0,  // ...for this many seconds sleeps until something touches it
    clothStack: 0.22,     // a curtain drawn fully open gathers into this share of its rail
    clothOpenSpeed: 0.5,  // m/s: how fast a curtain's rail rings slide when it is drawn
    clothBlend: 1.2,      // s: a cloth leaving the simulation turns into the shader's sway over this long
    clothWake: 0.25,      // m/s: the wind at a sleeping cloth changing by this much wakes it
    clothRustle: 0.06,    // m of push in a step: a rustle you hear (louder the harder)

    // hanging things (src/physics/hanging.js; how each kind swings: HANG_KINDS there)
    hangSleep: 0.002,     // m: swinging less than this (and slower than this per second), it rests
    hangNear: 30,         // m: hanging things farther than this from the eyes are not moved at all
    hangBounce: 0.4,      // a ball bounces off a lamp or a chandelier keeping this share of its speed
    hangCreak: 0.04,      // m: a swing wider than this creaks at its turning points (louder the wider)
  },
  // [attendant] The Attendant, the last night watchman (rules: src/game/attendant.js, figure:
  // src/actors/attendant.js). He never hurts anyone: if he catches you he walks you back to a bench.
  attendant: {
    height: 1.94,         // tall and thin; his eyes are at `eye`
    eye: 1.8,
    catchDistance: 1.1,   // this close (and not hidden) he takes you by the arm
    catchHeight: 1.3,     // ...if your feet are within this height of his (not on the gallery above him)
    senseEvery: 0.1,      // seconds between two looks and listens (cheap; nobody notices 0.1 s)
    arrive: 0.45,         // a point counts as reached this close (m)
    turnRate: 3.2,        // how quickly he turns to face where he walks (higher = snappier)
    directMax: 9,         // he walks straight to a place this near when nothing is in the way...
    // ...otherwise along his route points, and the last bit straight if it is at most this long
    approachMax: 6,
    // How far (m) a sound carries before his hearing and the walls take their share. Crouching
    // makes no sound at all; landings and splashes scale with how hard they were (0..1).
    noise: { run: 16, walk: 4.5, crouch: 0, swim: 3.5, jump: 5, land: 14, splash: 20 },
    wallDamp: 0.45,       // each wall between you and him keeps this share of the reach
    shrug: 0.2,           // a sound this faint (0..1 at his ear) makes him stop and listen, nothing more
    loud: 0.6,            // ...this loud and he comes at once, without the pause
    // Sight: a cone in front of him (half-angle in radians) and how far he sees you. In the dark
    // only `dark` metres; in daylight indoors up to `daylight` of the way to `lit`; with your
    // flashlight on, `lit`. His own lantern shows anyone within `lantern` metres, in the cone or not.
    cone: 0.95, dark: 4.0, lit: 26, daylight: 0.3, lantern: 2.6,
    crouchSight: 0.6,     // crouched (and the flashlight off) you are seen only this share as far
    submerged: 0.1,       // with this much water over your eyes, nobody can see you at all
    alert: 2,             // while investigating or searching he notices this many times faster
    forget: 0.6,          // a half-noticed glimpse fades at this rate (per second) once you are gone
    hideSeen: 1.5,        // you stepped into a locker this soon after he last saw you: he saw it
    wanderRadius: 9,      // while searching he looks round the route points this close to the place
    lookPause: [1.6, 3.2],   // seconds he stands still at each place he searches (random in between)
    // How strongly the drone (the low hum of unease) plays in each of his states, 0..1.
    tension: { patrol: 0, listen: 0.3, investigate: 0.55, search: 0.7, follow: 1, escort: 0.5, return: 0.15 },
    tensionRate: 0.6,     // how quickly the drone follows (per second): it swells, it does not jump
    droneReach: 28,       // the drone is only felt within this distance of him (m)
    stepStride: 0.82,     // metres between two of his footsteps
    creakEvery: [2.5, 6], // seconds between two creaks of the lantern handle while he walks
    lanternPower: 7,      // the lantern's light (a dim oil flame) and how far it reaches (m)
    lanternRange: 9,
    lanternPriority: 3,   // the lamp pool counts the lantern as this many lamps: near you, it keeps its light
    // The catch: how long he holds your arm before the picture goes dark, the dark itself, and
    // how long you take to come round on the bench.
    escort: { hold: 1.1, fade: 1.6, dark: 1.4, wake: 2.6, stand: 0.9 },
    farFromBench: 14,     // after a catch he goes back to his round at least this far from your bench
    benchReach: 3,        // passing a bench this close makes it the one you wake at
    // The spooky levels (Settings: Mood). 'off' has no entry: he never comes.
    levels: {
      // slow, hard of hearing, patient: he searches a long time, but you can slip away
      normal: { walk: 1.0, hurry: 1.55, follow: 2.0, hearing: 0.6, sight: 0.8, listen: 3.2, notice: 1.4,
        loseSight: 3.5, search: 24, grace: 30, drone: 0.35, opensLocker: false },
      // quicker on his feet, sharp ears and eyes, short warnings; sees you step into a locker
      hard: { walk: 1.25, hurry: 2.2, follow: 2.9, hearing: 1.0, sight: 1.15, listen: 1.2, notice: 0.5,
        loseSight: 6, search: 16, grace: 14, drone: 1, opensLocker: true, openReach: 5 },
    },
  },

  // Hiding (src/play/hide.js): a locker you step into with E, or deep water.
  hide: {
    enter: 0.55,          // seconds to step in (door opens, you turn round, door closes)
    exit: 0.45,           // seconds to step out
    lookYaw: 0.5,         // inside you can turn your head this far left and right (radians)...
    lookPitch: 0.3,       // ...and up and down
    breathEvery: [3.2, 4.2],   // seconds between two breaths you hear inside (quicker when he is near)
    breathNear: 6,        // he is "near" within this distance (m): your breathing quickens and quietens
  },
  // [/attendant]

  // [hunt] The horror under the water (design: docs/creatures.md). The scare director paces it
  // (rules: src/game/hunt.js), the Understudy hunts (src/actors/creature.js), the lesser
  // anomalies only frighten (src/actors/anomalies.js). Seconds, metres, m/s.
  hunt: {
    // The director: calm -> unease -> build-up -> false alarm | attack -> release -> quiet.
    // [shortest, longest] are picked between at random; calm and unease are shortened by the
    // depth and the level's pace (deeper and harder: sooner).
    calm: [55, 110],          // nothing at all
    unease: [22, 45],         // small wrong things: the lesser anomalies
    anomalyEvery: [10, 18],   // seconds between two lesser anomalies while uneasy
    buildup: 7.5,             // the four warnings are spread over this long...
    // ...each at this share of it: a whisper from nowhere, the drifting music skipping, your
    // bubbles stalling, the lamp flickering once. False alarms give the very same warnings.
    cues: { whisper: 0.06, musicSkip: 0.36, bubbles: 0.62, flicker: 0.88 },
    falseAlarm: 4.5,          // a glimpse, a lesser anomaly or nothing; then it is over
    // what a false alarm turns out to be (weights)
    falseKinds: { glimpse: 0.45, anomaly: 0.35, nothing: 0.2 },
    release: 6,               // the tension draining away
    quiet: [45, 75],          // after a false alarm: nothing at all...
    quietAfterAttack: [90, 140],   // ...after an attack you got away from...
    quietAfterKill: [120, 180],    // ...and after a death, the longest
    recentAttack: 300,        // an attack this recent halves the chance of the next one
    maxAttack: 75,            // an attack ends after this long whatever happens (it gives up)
    depthFull: 40,            // metres under the surface where the pace is the level's full pace...
    depthMin: 0.35,           // ...shallower it slows down, but never below this share of it
    // air is used this many times faster (DIVE's panic multiplier) in each moment
    panic: { calm: 1, unease: 1.08, buildup: 1.3, falseAlarm: 1.5, attack: 1.7, lit: 2.1, release: 1.15, quiet: 1 },
    tension: { calm: 0, unease: 0.18, buildup: 0.55, falseAlarm: 0.75, attack: 1, release: 0.3, quiet: 0 },
    tensionRate: 0.5,         // how quickly the dread drone follows (per second)

    // The Understudy. Its senses: the lamp (your flashlight) freezes it within `litCone` of the
    // beam's axis and `litRange` metres, when nothing is in between.
    creature: {
      height: 3.0,            // hem to crown, hanging upright
      litRange: 16, litCone: 0.4, edge: 0.22,   // ...it keeps `edge` radians outside the beam while stalking
      freezeAfter: 0.08,      // lit this long and it holds its pose...
      unfreezeAfter: 0.3,     // ...dark this long and it moves again
      behindAngle: 1.75,      // you look further away than this (radians) from it: it hurries
      appearDist: [10, 14],   // where it first shows itself: at the lamp's edge, this far...
      appearAngle: [0.62, 0.95],   // ...and this far off your view's centre (the beam is 0.5)
      enter: 1.3,             // the glimpse before an attack: it hangs there this long, still
      glimpse: [1.2, 3.5],    // a false alarm's glimpse: at least, at most (gone once out of view)
      seize: 1.15,            // this close to your eyes, the lunge has you
      lungeTime: 1.2,         // a lunge that has not reached you by then has missed
      bow: 2.4,               // held in the lamp too long, it bows for this long, then leaves
      refugeWait: 4.5,        // you are in an air pocket: it waits at the edge this long, staring
      refugeMargin: 1.4,      // ...this far outside it
      withdraw: 3.2,          // m/s leaving
      goneDist: 20,           // gone once this far, or out of view a moment
      bodyRadius: 0.45,       // it cannot pass gaps narrower than twice this
    },
    // The spooky setting (Settings: Mood). 'off' has no entry: no creature ever comes.
    levels: {
      normal: { pace: 1, attack: 0.3, maxFalse: 4, quiet: 1,
        stalk: 1.5, behind: 3.4, lungeRange: 5.2, windup: 0.6, lungeSpeed: 8.5, lungeTurn: 2.2,
        freezeWindup: true, holdMax: 5, loseSight: 5, flickerEvery: [3.5, 6], anomaly: 1 },
      hard: { pace: 1.6, attack: 0.45, maxFalse: 2, quiet: 0.7,
        stalk: 2.1, behind: 4.4, lungeRange: 6.2, windup: 0.38, lungeSpeed: 10.5, lungeTurn: 3,
        freezeWindup: false, holdMax: 8, loseSight: 8, flickerEvery: [2.2, 4], anomaly: 1.3 },
    },
    // The death: seized (the view is yanked to the mask), shaken, darkness tears across, black,
    // then dive.respawn() at the last air station, and the picture comes back.
    kill: { seize: 0.32, shake: 1.7, black: 1.5, wake: 1.8, shakeAmount: 0.09, grace: 6 },
    // The lesser anomalies
    anomaly: { life: [5, 9], near: [5, 10], spectatorTurn: 1.6, handReach: 0.9, puppetDrop: 3.2 },

    // Who an attack sends (weights): the Understudy most often, so it stays the one you dread;
    // the hunting anomalies (rules: src/game/anomalies.js, figures: src/actors/anomalies.js) break
    // the pattern, so you never quite know which rule will save you.
    attackKinds: { understudy: 0.55, mannequin: 0.15, stagehand: 0.15, risen: 0.15 },
    // The hunting anomalies. Each shows itself and makes its sound (`tell` seconds) before it
    // may move at all: the warning comes first, always.
    anomalies: {
      life: 50,               // seconds: an attack by one of them ends after this, whatever happens
      goneDist: 24,           // you got this far away: it is gone
      seize: 1.05,            // this close to your eyes, its lunge has you
      // a performer that moves only while you are not looking; a wooden creak each time it starts.
      // It shows itself inside your view, just past the lamp's beam (appearAngle, radians off the
      // view's centre): you have to have seen it once for its rule to be fair.
      mannequin: { tell: 2.4, speed: 2.4, reach: 1.25, creakEvery: 0.8, appear: [7, 10], appearAngle: [0.36, 0.6] },
      // a stagehand crawling overhead, ticking; over you it stops, ticks, and drops. The lamp
      // drives it back up into the dark.
      stagehand: { tell: 2.2, speed: 2.8, above: 2.4, drop: 1.4, tickEvery: 0.32, windup: 1.0, lungeSpeed: 6.5, lungeTurn: 2.4, lungeTime: 1.0, recoil: 2.4, recoilSpeed: 3.2, appear: [9, 12] },
      // the audience turns as one (a murmur through the rows), then one stands and follows
      risen: { tell: 2.8, slow: 0.6, speed: 2.2, lungeRange: 3.4, windup: 0.85, lungeSpeed: 6.2, lungeTurn: 2.2, lungeTime: 1.1, rows: 13, minDist: 3.5 },
    },
  },
  // [/hunt]

  // [talk] The townsfolk and the echoes of 1912 (rules: src/game/dialogue.js, figures:
  // src/actors/npc.js, the talk box: src/ui/dialogue.js, wiring: src/play/talk.js).
  talk: {
    readBase: 1.6,        // a line stays up this long plus readPerChar per letter (an echo's
    readPerChar: 0.055,   // subtitles, a townsperson's mouth moving), between readMin and readMax
    readMin: 2.4,
    readMax: 9,
    lookNear: 4,          // townsfolk turn their head and eyes to you within this distance (m)
    nextDoor: 45,         // people of the zone next door are only drawn within this many metres of you:
                          // from across a hall they are behind its walls, and drawing them cost 40 000 triangles
    headYaw: 1.05,        // how far a head turns left or right (radians); the chest helps beyond
    headPitch: 0.45,      // ...and up or down
    blinkEvery: [2.2, 5.5],   // seconds between two blinks
    turnToTalk: 4.5,      // how quickly your view turns to the face of the one you talk to
    personFill: 2.2,      // townsfolk take this many times the probe grid's soft light (faces must read)
    echoFadeIn: 1.6,      // seconds an echo takes to brighten out of the air...
    echoFadeOut: 2.2,     // ...and to fade away after its last line
    echoTail: 1.2,        // a pause after the last line before it fades
    echoHeight: 3,        // an echo starts only for a player within this height of its place (m)
    echoLeave: 2.5,       // walking further than this many radii away stops an echo half way
  },
  // [/talk]
};
