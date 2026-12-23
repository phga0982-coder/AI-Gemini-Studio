/* Main Game Engine — Đường Quỷ: Chuyến Xe Cùng H (Dead Rails-style pickup vs demons) */
(function(){
  'use strict';

  var ROUTE_LEN = 5000; // A (z=0) -> B (z=-5000)
  var ROAD_HALF = 7.2;
  var CHUNK_LEN = 120;

  var CHECKPOINTS = [
    { dist: 0,    name: 'Điểm A · Trạm Khởi Đầu',      msg: 'H: "Nhặt súng quanh trạm [E], nhảy lên cốp xe rồi bấm CHẠY XE [G]!"', shops: 2, wave: 0 },
    { dist: 900,  name: 'Thị Trấn Tạp Hóa',           msg: 'H: "Tới Thị Trấn Tạp Hóa rồi! Có xăng & đạn trong quán."', shops: 4, wave: 4 },
    { dist: 1800, name: 'Ngã Ba Sửa Xe',              msg: 'H: "Cẩn thận! Ngã Ba Sửa Xe có Quỷ Khổng Lồ!"', shops: 4, wave: 5, brute: true },
    { dist: 2700, name: 'Phố Chợ Cổ',                 msg: 'H: "Phố Chợ Cổ bỏ hoang — tranh thủ gom đồ nâng cấp xe [U]!"', shops: 6, wave: 7, brute: true },
    { dist: 3600, name: 'Xưởng Điện Tử Bỏ Hoang',    msg: 'H: "Trời sập tối rồi... Bật đèn pha, bầy quỷ đang ùa tới!"', shops: 5, wave: 8, brute: true },
    { dist: 4400, name: 'Đèo Quỷ · Trùm Xuất Hiện',   msg: 'H: "CHÚA QUỶ ĐANG CHẶN ĐƯỜNG! Hạ nó để mở lối tới Điểm B!"', shops: 2, wave: 6, boss: true },
    { dist: 5000, name: 'Điểm B · Pháo Đài An Toàn', msg: 'H: "TỚI RỒI! CHÚNG TA THOÁT KHỎI ĐƯỜNG QUỶ RỒI!"', shops: 0, wave: 0 }
  ];

  var WEAPONS = [
    { id: 'bat',     name: 'Gậy sắt',  mag: 0,  pellets: 1, spread: 0,     dmg: 48, cd: 0.44, reload: 0,   range: 3.4 },
    { id: 'pistol',  name: 'Súng lục', mag: 12, pellets: 1, spread: 0.025, dmg: 32, cd: 0.24, reload: 1.0, range: 52 },
    { id: 'shotgun', name: 'Shotgun',  mag: 6,  pellets: 6, spread: 0.09,  dmg: 26, cd: 0.68, reload: 1.4, range: 36 }
  ];

  // Three.js core
  var renderer, scene, camera, sunLight, hemiLight, ambLight;
  var truck, player, playerGunMesh = null;
  var chunks = {};
  var housesCol = [];
  var demons = [];
  var pickups = [];
  var tracers = [];
  var projectiles = [];
  var sparks = [];

  // Game state
  var state = null;
  var keys = {};
  var mouseLocked = false;
  var isDragging = false;
  var lastMouse = { x: 0, y: 0 };
  var firing = false;
  var lastTime = 0;
  var animT = 0;
  var titleAngle = 0;
  var hSayTimer = 0;
  var lastCheckpointIdx = 0;

  // Mobile / Touch input state
  var isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var joyInput = { x: 0, y: 0 };
  var joyTouchId = null;
  var joyCenter = { x: 0, y: 0, maxR: 40 };
  var aimTouchId = null;
  var aimLast = { x: 0, y: 0 };
  var fireTouchId = null;
  var fireLast = { x: 0, y: 0 };
  var portraitDismissed = false;
  var settingsReturnMode = 'title';
  var aimSens = 1.0;
  try {
    var savedSens = parseFloat(localStorage.getItem('xm_aim_sens'));
    if(!isNaN(savedSens)) aimSens = Math.max(0.3, Math.min(2.5, savedSens));
  } catch(_){}

  // UI refs
  var $ = function(id){ return document.getElementById(id); };

  function resetState(){
    return {
      mode: 'title', // title | playing | paused | upgrade | settings | victory | gameover
      dist: 0,
      truckX: 0,
      truckZ: 0,
      truckSpeed: 0,
      truckDriving: false,
      truckHp: 120,
      truckMaxHp: 120,
      fuel: 100,
      maxFuel: 100,
      fuelCans: 2,
      gold: 40,
      kills: 0,
      medkits: 2,
      playerHp: 100,
      playerMaxHp: 100,
      onTruck: false,
      onBed: false,
      touchingTruck: false,
      sprintToggled: false,
      nearestPickup: null,
      playerY: 0,
      playerVy: 0,
      onGround: true,
      worldX: 0,
      worldZ: 7.4,
      yaw: 0, // facing forward (-Z) toward the big pickup truck & Point B
      pitch: -0.02,
      weaponIdx: 0, // start ONLY with bat
      unlockedWeapons: { bat: true, pistol: false, shotgun: false },
      mag: [0, 12, 6],
      reserveAmmo: 10,
      reloadTimer: 0,
      fireCd: 0,
      swingTimer: 0,
      turretCd: 0,
      hGunCd: 0,
      spawnTimer: 1.8,
      hurtFlash: 0,
      hitMarker: 0,
      shake: 0,
      upgrades: { ram: false, turret: false, turbo: false, tank: false },
      triggeredCp: {},
      bossSpawned: false,
      bossAlive: false
    };
  }

  function hSay(text, dur){
    var el = $('h-chat');
    if(!el) return;
    el.textContent = text;
    el.classList.add('show');
    hSayTimer = dur || 4.8;
  }

  function toast(text, kind){
    var box = $('toasts'); if(!box) return;
    var d = document.createElement('div');
    d.className = 'toast ' + (kind || 'info');
    d.textContent = text;
    box.appendChild(d);
    setTimeout(function(){ d.classList.add('out'); }, 2200);
    setTimeout(function(){ if(d.parentNode) d.parentNode.removeChild(d); }, 2700);
  }

  function initThree(){
    var canvas = $('game-canvas');
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !isTouchDevice, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x88b4d8);
    scene.fog = new THREE.FogExp2(0x88b4d8, 0.0082);

    camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.15, 220);

    // Lighting
    hemiLight = new THREE.HemisphereLight(0xdceeff, 0x6b5b4a, 0.72);
    scene.add(hemiLight);

    ambLight = new THREE.AmbientLight(0xfff5e6, 0.25);
    scene.add(ambLight);

    sunLight = new THREE.DirectionalLight(0xfff1d6, 1.15);
    sunLight.position.set(28, 42, 18);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 140;
    var sc = 42;
    sunLight.shadow.camera.left = -sc; sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc; sunLight.shadow.camera.bottom = -sc;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // Start Station (A) & Final Fortress (B)
    var gateA = XM_HOUSES.buildStartGate();
    gateA.position.set(0, 0, 0);
    scene.add(gateA);

    var fortB = XM_HOUSES.buildFinishFortress();
    fortB.position.set(0, 0, -ROUTE_LEN);
    scene.add(fortB);

    // Big-trunk pickup truck with H
    truck = XM_TRUCK.buildPickupTruck();
    scene.add(truck.group);

    // Player character (exact XuongMay_V13_3D human model!)
    player = XM_PERSON.makePerson('#0284c7', '#1e293b', XM_PERSON.SKINS[0], '#14151a', 'short', false, 1.0, 'hoodie');
    scene.add(player.g);

    attachWeaponMesh();
    window.addEventListener('resize', onResize);
  }

  function attachWeaponMesh(){
    if(playerGunMesh && playerGunMesh.parent) playerGunMesh.parent.remove(playerGunMesh);
    var w = WEAPONS[state ? state.weaponIdx : 0];
    playerGunMesh = XM_PERSON.makeGunMesh(w.id);
    if(w.id === 'bat'){
      playerGunMesh.position.set(0, -0.34, 0.04);
      playerGunMesh.rotation.x = Math.PI * 0.5;
    } else {
      playerGunMesh.position.set(0.02, -0.30, 0.06);
      playerGunMesh.rotation.x = -Math.PI * 0.5;
    }
    player.foreR.add(playerGunMesh);
  }

  function onResize(){
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  // === CHUNK STREAMING (Road + Upgraded Houses + Trees + Loot) ===
  var roadTex = null;
  function getRoadTex(){
    if(roadTex) return roadTex;
    var cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
    var g = cv.getContext('2d');
    g.fillStyle = '#383c42'; g.fillRect(0, 0, 256, 512);
    // asphalt grain
    for(var i = 0; i < 1800; i++){
      var v = 42 + Math.floor(Math.random()*36);
      g.fillStyle = 'rgba('+v+','+v+','+v+',0.35)';
      g.fillRect(Math.random()*256, Math.random()*512, 2, 2);
    }
    // outer white lane lines
    g.fillStyle = 'rgba(241,245,249,0.75)';
    g.fillRect(10, 0, 6, 512);
    g.fillRect(240, 0, 6, 512);
    // dashed yellow center line
    g.fillStyle = '#eab308';
    for(var y = 0; y < 512; y += 64){
      g.fillRect(124, y + 10, 8, 36);
    }
    roadTex = new THREE.CanvasTexture(cv);
    roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.repeat.set(1, 5);
    return roadTex;
  }

  var groundMat = new THREE.MeshStandardMaterial({ color: 0x7c6e54, roughness: 0.96 });
  var roadMat   = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, map: null });
  var poleMat   = new THREE.MeshStandardMaterial({ color: 0x4b4238, roughness: 0.9 });
  var shoulderMat = new THREE.MeshStandardMaterial({ color: 0x9c8e72, roughness: 0.95 });

  function getCheckpointForChunk(zCenter){
    var dist = -zCenter;
    for(var i = 0; i < CHECKPOINTS.length; i++){
      if(Math.abs(dist - CHECKPOINTS[i].dist) < CHUNK_LEN * 0.65) return CHECKPOINTS[i];
    }
    return null;
  }

  function getGroundY(x, z){
    if(Math.abs(x) <= 11.2 && z >= -11.0 && z <= 13.8) return 0.04;
    return 0.01;
  }

  function buildChunk(idx){
    if(chunks[idx]) return;
    if(!roadMat.map) roadMat.map = getRoadTex();
    var grp = new THREE.Group();
    var zStart = -idx * CHUNK_LEN;
    var zMid = zStart - CHUNK_LEN / 2;
    var chunkCols = [];
    var chunkPickups = [];

    // Wide terrain ground
    var gMesh = new THREE.Mesh(new THREE.PlaneGeometry(180, CHUNK_LEN), groundMat);
    gMesh.rotation.x = -Math.PI/2;
    gMesh.position.set(0, -0.02, zMid);
    gMesh.receiveShadow = true;
    grp.add(gMesh);

    // Asphalt highway + dirt shoulders
    var rMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, CHUNK_LEN), roadMat);
    rMesh.rotation.x = -Math.PI/2;
    rMesh.position.set(0, 0.01, zMid);
    rMesh.receiveShadow = true;
    grp.add(rMesh);

    [-1, 1].forEach(function(sd){
      var sh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, CHUNK_LEN), shoulderMat);
      sh.rotation.x = -Math.PI/2;
      sh.position.set(sd * (ROAD_HALF + 2.1), 0.0, zMid);
      sh.receiveShadow = true;
      grp.add(sh);
    });

    // Utility poles along right side
    for(var pz = 15; pz < CHUNK_LEN; pz += 38){
      var wz = zStart - pz;
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7.2, 6), poleMat);
      pole.position.set(ROAD_HALF + 1.8, 3.6, wz);
      pole.castShadow = true;
      grp.add(pole);
      var arm = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.14), poleMat);
      arm.position.set(ROAD_HALF + 1.1, 6.9, wz);
      grp.add(arm);
    }

    // Determine if this chunk is a town/checkpoint or rural highway
    var cp = idx >= 0 ? getCheckpointForChunk(zMid) : null;
    var seedBase = Math.abs(idx * 131 + 17);
    var houseCount = cp ? Math.max(2, cp.shops) : (idx > 0 && idx * CHUNK_LEN < ROUTE_LEN ? 2 : 0);

    if(idx === -1){
      // Scenic street houses behind the rear Station barrier (z > +13) so looking back is full & rich
      [26, 56].forEach(function(bz, bi){
        [-1, 1].forEach(function(sd, si){
          var bh = XM_HOUSES.buildUpgradedHouse({
            seed: 40 + bi * 7 + si,
            shop: bi === 0,
            shopData: XM_HOUSES.SHOPK[(bi * 2 + si + 1) % XM_HOUSES.SHOPK.length],
            floors: (bi + si) % 2 === 0 ? 2 : 1,
            openFront: false
          });
          bh.group.position.set(sd * (ROAD_HALF + 8.6), 0, bz);
          bh.group.rotation.y = sd < 0 ? Math.PI/2 : -Math.PI/2;
          grp.add(bh.group);
        });
      });
    } else if(idx === 0){
      // Starting Station colliders (Fuel Island left, Dispatch Booth right) + grounded station loot
      chunkCols.push({ x: -9.8, z: 1.0, hw: 2.7, hd: 5.8 });
      chunkCols.push({ x: 9.8, z: 1.5, hw: 2.5, hd: 4.4 });
      spawnLootAt(grp, chunkPickups, -6.2, 1.2, 'fuel');
      spawnLootAt(grp, chunkPickups, 6.2, 3.0, 'gun_pistol');
      spawnLootAt(grp, chunkPickups, 6.2, -1.5, 'ammo');

      // Starter village shops just past the departure gate
      [-1, 1].forEach(function(sd, si){
        var hs = XM_HOUSES.buildUpgradedHouse({
          seed: 10 + si,
          shop: true,
          shopData: XM_HOUSES.SHOPK[si === 0 ? 3 : 0], // Sửa Xe & Tạp Hóa
          floors: 2,
          openFront: true
        });
        hs.group.position.set(sd * (ROAD_HALF + 8.6), 0, -30);
        hs.group.rotation.y = sd < 0 ? Math.PI/2 : -Math.PI/2;
        grp.add(hs.group);
        chunkCols.push({ x: hs.group.position.x, z: -30, hw: hs.d/2, hd: hs.w/2 });
        spawnLootAt(grp, chunkPickups, sd * (ROAD_HALF + 4.4), -30, si === 0 ? 'gun_shotgun' : 'fuel');
      });
    } else if(idx > 0 && idx * CHUNK_LEN < ROUTE_LEN){
      for(var hi = 0; hi < houseCount; hi++){
        var sd = (hi % 2 === 0) ? -1 : 1;
        var slot = Math.floor(hi / 2);
        var zPos = zStart - 22 - slot * 24 - (hi % 2) * 8;
        if(zPos < -ROUTE_LEN + 40) continue;
        var isShop = cp ? true : ((seedBase + hi) % 2 === 0);
        var hObj = XM_HOUSES.buildUpgradedHouse({
          seed: seedBase + hi * 17,
          shop: isShop,
          shopData: XM_HOUSES.SHOPK[(seedBase + hi * 3) % XM_HOUSES.SHOPK.length],
          floors: ((seedBase + hi) % 3 === 0) ? 2 : 1,
          openFront: isShop
        });
        var xPos = sd * (ROAD_HALF + 8.2 + (isShop ? 0.0 : 1.8));
        hObj.group.position.set(xPos, 0, zPos);
        hObj.group.rotation.y = sd < 0 ? Math.PI/2 : -Math.PI/2;
        grp.add(hObj.group);
        chunkCols.push({ x: xPos, z: zPos, hw: hObj.d/2 + 0.2, hd: hObj.w/2 + 0.2 });

        // Spawn physical ground loot near shopfront / roadside!
        var lootTypes = ['fuel', 'ammo', 'med', 'gold'];
        var lt = lootTypes[(seedBase + hi) % lootTypes.length];
        if(cp && hi === 0) lt = 'fuel';
        else if(cp && hi === 1) lt = 'ammo';
        else if(cp && hi === 2) lt = (idx % 2 === 0) ? 'gun_shotgun' : 'gun_pistol';
        else if(isShop && (seedBase + hi) % 6 === 0) lt = (hi % 2 === 0) ? 'gun_pistol' : 'gun_shotgun';
        var lx = sd * (ROAD_HALF + 3.6);
        spawnLootAt(grp, chunkPickups, lx, zPos, lt);
      }
    }

    // Roadside trees & bushes
    for(var ti = 0; ti < 10; ti++){
      var tsd = (ti % 2 === 0) ? -1 : 1;
      var tx = tsd * (ROAD_HALF + 16 + ((ti * 19 + seedBase) % 28));
      var tz = zStart - 6 - ((ti * 13) % (CHUNK_LEN - 12));
      var tree = XM_HOUSES.buildRoadTree(seedBase + ti * 7);
      tree.position.set(tx, 0, tz);
      grp.add(tree);
    }

    scene.add(grp);
    chunks[idx] = { group: grp, cols: chunkCols, pickups: chunkPickups };
    for(var c = 0; c < chunkCols.length; c++) housesCol.push(chunkCols[c]);
  }

  var PICKUP_CFG = {
    fuel:        { col: 0xef4444, h: 0.52, w: 0.36, d: 0.24, restY: 0.26, label: '⛽ Bình xăng' },
    ammo:        { col: 0x84cc16, h: 0.34, w: 0.46, d: 0.30, restY: 0.17, label: '🔫 Hộp đạn' },
    med:         { col: 0xf8fafc, h: 0.30, w: 0.42, d: 0.32, restY: 0.15, label: '✚ Hộp y tế' },
    gold:        { col: 0xfbbf24, h: 0.36, w: 0.36, d: 0.36, restY: 0.18, label: '★ Vàng' },
    gun_pistol:  { col: 0x38bdf8, h: 0.12, w: 0.34, d: 0.22, restY: 0.06, label: '🔫 Súng lục' },
    gun_shotgun: { col: 0xf59e0b, h: 0.14, w: 0.65, d: 0.24, restY: 0.07, label: '💥 Shotgun' }
  };

  function spawnLootAt(parent, list, x, z, type, dropOpts){
    var cfg = PICKUP_CFG[type] || PICKUP_CFG.ammo;
    var g = new THREE.Group();
    var groundY = getGroundY(x, z);
    var startY = (dropOpts && typeof dropOpts.y === 'number') ? dropOpts.y : (groundY + cfg.restY + 0.12);
    g.position.set(x, startY, z);
    g.rotation.y = Math.random() * Math.PI * 2;

    if(type === 'gun_pistol' || type === 'gun_shotgun'){
      var gun = XM_PERSON.makeGunMesh(type === 'gun_pistol' ? 'pistol' : 'shotgun');
      var sc = (type === 'gun_pistol') ? 1.65 : 1.32;
      gun.scale.set(sc, sc, sc);
      // Lay gun flat on its side on the ground
      gun.rotation.z = Math.PI * 0.5;
      gun.position.y = 0.01;
      gun.traverse(function(ch){ if(ch.isMesh) ch.castShadow = true; });
      g.add(gun);
    } else {
      var m = new THREE.Mesh(
        new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d),
        new THREE.MeshStandardMaterial({ color: cfg.col, emissive: cfg.col, emissiveIntensity: 0.28, roughness: 0.42, metalness: 0.3 })
      );
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      if(type === 'med'){
        var red = new THREE.MeshBasicMaterial({ color: 0xef4444 });
        var c1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.34), red);
        var c2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.34), red);
        g.add(c1); g.add(c2);
      }
    }

    var sp = XM_PERSON.makeLabelSprite(cfg.label, 'rgba(15,23,42,0.84)', '#fef9c3');
    sp.scale.set(1.12, 0.40, 1);
    sp.position.y = cfg.restY + 0.48;
    g.add(sp);

    // Subtle ground highlight ring resting directly on floor
    var ringMat = new THREE.MeshBasicMaterial({ color: cfg.col, side: THREE.DoubleSide, transparent: true, opacity: 0.48 });
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 18), ringMat);
    ring.rotation.x = -Math.PI/2;
    ring.position.y = -cfg.restY + 0.015;
    g.add(ring);

    parent.add(g);
    var obj = {
      mesh: g,
      ring: ring,
      ringMat: ringMat,
      x: x,
      y: startY,
      z: z,
      vx: (dropOpts && dropOpts.vx) || 0,
      vy: (dropOpts && dropOpts.vy) || 0,
      vz: (dropOpts && dropOpts.vz) || 0,
      restY: cfg.restY,
      settled: false,
      type: type,
      label: cfg.label,
      taken: false
    };
    list.push(obj);
    pickups.push(obj);
    return obj;
  }

  function manageChunks(){
    var curIdx = Math.max(0, Math.floor(-state.truckZ / CHUNK_LEN));
    var minIdx = Math.max(-2, curIdx - 2);
    for(var i = minIdx; i <= curIdx + 2; i++){
      if(i * CHUNK_LEN <= ROUTE_LEN + 240) buildChunk(i);
    }
    Object.keys(chunks).forEach(function(k){
      var idx = parseInt(k, 10);
      if(idx < minIdx || idx > curIdx + 3){
        var ch = chunks[k];
        scene.remove(ch.group);
        ch.pickups.forEach(function(p){
          var pi = pickups.indexOf(p);
          if(pi >= 0) pickups.splice(pi, 1);
        });
        ch.cols.forEach(function(c){
          var ci = housesCol.indexOf(c);
          if(ci >= 0) housesCol.splice(ci, 1);
        });
        delete chunks[k];
      }
    });
  }

  // === DEMONS ===
  function spawnDemon(type, x, z){
    var d = XM_PERSON.makeDemon(type);
    d.g.position.set(x, 0, z);
    // Health bar above demon
    var bg = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.12), new THREE.MeshBasicMaterial({color:0x111827, side:THREE.DoubleSide}));
    bg.position.set(0, 2.15, 0);
    d.g.add(bg);
    var fg = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.08), new THREE.MeshBasicMaterial({color:type==='boss'?0xff0044:0xef4444, side:THREE.DoubleSide}));
    fg.position.set(0, 2.15, 0.01);
    d.g.add(fg);
    d.hpBar = fg;
    d.hpBarBg = bg;
    d.atkCd = 0;
    d.spitCd = 2.0 + Math.random()*1.5;
    scene.add(d.g);
    demons.push(d);
    if(type === 'boss') state.bossAlive = true;
    return d;
  }

  function spawnWave(count, zCenter, includeBrute, includeBoss){
    var types = ['walker', 'walker', 'runner', 'spitter'];
    for(var i = 0; i < count; i++){
      var side = (i % 2 === 0) ? -1 : 1;
      var x = side * (ROAD_HALF + 3 + Math.random() * 14);
      var z = zCenter + (Math.random() - 0.5) * 32;
      var t = types[Math.floor(Math.random() * types.length)];
      spawnDemon(t, x, z);
    }
    if(includeBrute) spawnDemon('brute', (Math.random()>0.5?1:-1)*5.5, zCenter - 12);
    if(includeBoss && !state.bossSpawned){
      state.bossSpawned = true;
      spawnDemon('boss', 0, zCenter - 18);
      hSay('H: "CHÚA QUỶ XUẤT HIỆN! BẮN LIÊN TỤC!"', 6.0);
      toast('⚠ CHÚA QUỶ XUẤT HIỆN!', 'danger');
    }
  }

  // === TRACERS & SPARKS ===
  function addTracer(from, to, color){
    var geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    var line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: color || 0xffe49e, transparent: true, opacity: 0.9 }));
    scene.add(line);
    tracers.push({ line: line, life: 0.07 });
  }

  function addSpark(pos, color, count){
    var mat = new THREE.MeshBasicMaterial({ color: color || 0xff4422 });
    var geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    for(var i = 0; i < (count || 6); i++){
      var m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      scene.add(m);
      sparks.push({
        mesh: m,
        vx: (Math.random()-0.5)*7,
        vy: 2 + Math.random()*5,
        vz: (Math.random()-0.5)*7,
        life: 0.35 + Math.random()*0.25
      });
    }
  }

  // === COMBAT ===
  function getAimOrigin(){
    return camera.position.clone();
  }
  function getAimDir(){
    var dir = new THREE.Vector3(0, 0, -1);
    dir.applyQuaternion(camera.quaternion).normalize();
    return dir;
  }

  function damageDemon(d, dmg, hitPos){
    d.hp -= dmg;
    state.hitMarker = 0.16;
    if(hitPos) addSpark(hitPos, d.demonType === 'boss' ? 0xff0066 : 0xff3b30, 5);
    XM_AUDIO.playHit();
    if(d.hpBar){
      var ratio = Math.max(0, d.hp / d.maxHp);
      d.hpBar.scale.x = Math.max(0.01, ratio);
      d.hpBar.position.x = -0.42 * (1 - ratio);
    }
    if(d.hp <= 0){
      scene.remove(d.g);
      var idx = demons.indexOf(d);
      if(idx >= 0) demons.splice(idx, 1);
      state.kills++;
      state.gold += d.gold;
      XM_AUDIO.playKill();
      addSpark(d.g.position.clone().add(new THREE.Vector3(0,1.0,0)), 0xef4444, 14);
      if(d.demonType === 'boss'){
        state.bossAlive = false;
        toast('🏆 ĐÃ HẠ CHÚA QUỶ! +250 VÀNG', 'gold');
        hSay('H: "HẠ ĐƯỢC NÓ RỒI! PHÓNG THẲNG TỚI ĐIỂM B!"', 6);
      }
      // Drop physical ground loot on enemy defeat
      var dropChance = (d.demonType === 'brute' || d.demonType === 'boss') ? 1.0 : 0.28;
      if(Math.random() < dropChance){
        var curIdx = Math.max(0, Math.floor(-d.g.position.z / CHUNK_LEN));
        var dropChunk = chunks[curIdx] || chunks[0];
        if(dropChunk){
          var dtType = Math.random() < 0.42 ? 'fuel' : 'ammo';
          if(d.demonType === 'brute' || d.demonType === 'boss'){
            if(!state.unlockedWeapons.shotgun) dtType = 'gun_shotgun';
            else if(!state.unlockedWeapons.pistol) dtType = 'gun_pistol';
            else dtType = Math.random() < 0.5 ? 'ammo' : 'med';
          } else if(!state.unlockedWeapons.pistol && Math.random() < 0.18){
            dtType = 'gun_pistol';
          }
          spawnLootAt(dropChunk.group, dropChunk.pickups, d.g.position.x, d.g.position.z, dtType, {
            y: 1.05,
            vy: 4.2 + Math.random() * 2.2,
            vx: (Math.random() - 0.5) * 3.6,
            vz: (Math.random() - 0.5) * 3.6
          });
        }
      }
    }
  }

  function fireWeapon(){
    if(state.mode !== 'playing' || state.fireCd > 0 || state.reloadTimer > 0) return;
    var w = WEAPONS[state.weaponIdx];

    if(w.id === 'bat'){
      state.fireCd = w.cd;
      state.swingTimer = 0.22;
      XM_AUDIO.playBat();
      var pPos = new THREE.Vector3(state.worldX, 1.2, state.worldZ);
      var fwd = getAimDir();
      for(var i = demons.length - 1; i >= 0; i--){
        var d = demons[i];
        var dv = d.g.position.clone().add(new THREE.Vector3(0,1.0,0)).sub(pPos);
        if(dv.length() <= w.range + 0.8 && dv.normalize().dot(fwd) > 0.25){
          damageDemon(d, w.dmg, d.g.position.clone().add(new THREE.Vector3(0,1.1,0)));
        }
      }
      return;
    }

    if(state.mag[state.weaponIdx] <= 0){
      startReload();
      return;
    }

    state.mag[state.weaponIdx]--;
    state.fireCd = w.cd;
    state.shake = Math.max(state.shake, w.id === 'shotgun' ? 0.14 : 0.05);
    if(w.id === 'shotgun') XM_AUDIO.playShotgun();
    else XM_AUDIO.playPistol();

    var origin = getAimOrigin();
    var baseDir = getAimDir();

    for(var p = 0; p < w.pellets; p++){
      var dir = baseDir.clone();
      dir.x += (Math.random() - 0.5) * w.spread;
      dir.y += (Math.random() - 0.5) * w.spread;
      dir.z += (Math.random() - 0.5) * w.spread;
      dir.normalize();

      var bestT = w.range;
      var bestD = null;
      for(var j = 0; j < demons.length; j++){
        var dm = demons[j];
        var r = dm.demonType === 'boss' ? 1.5 : (dm.demonType === 'brute' ? 1.1 : 0.78);
        var center = dm.g.position.clone().add(new THREE.Vector3(0, dm.demonType==='boss'?1.9:1.1, 0));
        var toC = center.sub(origin);
        var proj = toC.dot(dir);
        if(proj > 0 && proj < bestT){
          var perpSq = toC.lengthSq() - proj * proj;
          if(perpSq <= r * r){
            bestT = proj;
            bestD = dm;
          }
        }
      }
      var endPt = origin.clone().addScaledVector(dir, bestT);
      addTracer(origin.clone().addScaledVector(dir, 1.1).add(new THREE.Vector3(0,-0.25,0)), endPt, w.id==='shotgun'?0xffd27d:0xfff3b0);
      if(bestD) damageDemon(bestD, w.dmg, endPt);
    }

    if(state.mag[state.weaponIdx] === 0 && state.reserveAmmo > 0) startReload();
  }

  function startReload(){
    var w = WEAPONS[state.weaponIdx];
    if(w.id === 'bat' || state.reloadTimer > 0) return;
    if(state.mag[state.weaponIdx] >= w.mag || state.reserveAmmo <= 0) return;
    state.reloadTimer = w.reload;
    XM_AUDIO.playReload();
    toast('Đang nạp đạn ' + w.name + '...', 'info');
  }

  function syncWeaponTabs(){
    var tabs = document.querySelectorAll('.wp-tab');
    for(var i = 0; i < tabs.length; i++){
      var idx = parseInt(tabs[i].getAttribute('data-wp'), 10);
      var w = WEAPONS[idx];
      var unlocked = !!(state && state.unlockedWeapons && state.unlockedWeapons[w.id]);
      tabs[i].classList.toggle('active', !!(state && idx === state.weaponIdx));
      tabs[i].classList.toggle('locked', !unlocked);
      if(w.id === 'bat') tabs[i].textContent = '1 · Gậy';
      else if(w.id === 'pistol') tabs[i].textContent = unlocked ? '2 · Lục' : '🔒 Lục';
      else if(w.id === 'shotgun') tabs[i].textContent = unlocked ? '3 · Shotgun' : '🔒 Shotgun';
    }
  }

  function switchWeapon(idx){
    if(idx < 0 || idx >= WEAPONS.length || state.weaponIdx === idx) return;
    var w = WEAPONS[idx];
    if(!state.unlockedWeapons || !state.unlockedWeapons[w.id]){
      toast('Chưa có ' + w.name + '! Hãy tìm nhặt trên mặt đất.', 'info');
      return;
    }
    state.weaponIdx = idx;
    state.reloadTimer = 0;
    attachWeaponMesh();
    syncWeaponTabs();
    toast('Vũ khí: ' + w.name, 'info');
  }

  function pickupNearestItem(){
    if(!state || state.mode !== 'playing' || !state.nearestPickup) return;
    var pk = state.nearestPickup;
    if(pk.taken) return;
    pk.taken = true;
    if(pk.mesh.parent) pk.mesh.parent.remove(pk.mesh);
    var pIdx = pickups.indexOf(pk);
    if(pIdx >= 0) pickups.splice(pIdx, 1);
    state.nearestPickup = null;
    XM_AUDIO.playLoot();

    if(pk.type === 'fuel'){
      state.fuelCans++;
      toast('+1 Bình Xăng (Cốp xe) · Bấm ⛽ để đổ', 'good');
    } else if(pk.type === 'ammo'){
      state.reserveAmmo += 18;
      toast('+18 Viên Đạn', 'good');
    } else if(pk.type === 'med'){
      state.medkits++;
      toast('+1 Hộp Y Tế · Bấm ✚ để dùng', 'good');
    } else if(pk.type === 'gold'){
      state.gold += 30;
      toast('+30 Vàng / Phế liệu', 'gold');
    } else if(pk.type === 'gun_pistol'){
      if(!state.unlockedWeapons.pistol){
        state.unlockedWeapons.pistol = true;
        state.mag[1] = WEAPONS[1].mag;
        state.reserveAmmo += 12;
        syncWeaponTabs();
        toast('🔫 Đã nhặt Súng Lục! (+12 đạn)', 'gold');
        if(state.weaponIdx === 0) switchWeapon(1);
      } else {
        state.reserveAmmo += 16;
        toast('🔫 Đã nhặt đạn Súng Lục (+16 đạn)', 'good');
      }
    } else if(pk.type === 'gun_shotgun'){
      if(!state.unlockedWeapons.shotgun){
        state.unlockedWeapons.shotgun = true;
        state.mag[2] = WEAPONS[2].mag;
        state.reserveAmmo += 8;
        syncWeaponTabs();
        toast('💥 Đã nhặt Shotgun! (+8 đạn)', 'gold');
        if(state.weaponIdx === 0) switchWeapon(2);
      } else {
        state.reserveAmmo += 10;
        toast('💥 Đã nhặt đạn Shotgun (+10 đạn)', 'good');
      }
    }
    truck.rebuildCargoVisuals(state);
  }

  function toggleSprint(){
    if(!state || state.mode !== 'playing') return;
    state.sprintToggled = !state.sprintToggled;
    if($('btn-sprint')) $('btn-sprint').classList.toggle('active', state.sprintToggled);
  }

  function useMedkit(){
    if(state.medkits <= 0 || state.playerHp >= state.playerMaxHp) return;
    state.medkits--;
    state.playerHp = Math.min(state.playerMaxHp, state.playerHp + 45);
    XM_AUDIO.playLoot();
    toast('Đã dùng hộp y tế (+45 HP)', 'good');
    truck.rebuildCargoVisuals(state);
  }

  function refuelTruck(){
    if(state.fuelCans <= 0 || state.fuel >= state.maxFuel - 2) return;
    state.fuelCans--;
    state.fuel = Math.min(state.maxFuel, state.fuel + 45);
    XM_AUDIO.playLoot();
    hSay('H: "Đầy xăng rồi! Sẵn sàng phóng tiếp!"', 3.5);
    toast('Đã đổ xăng (+45 Xăng)', 'good');
    truck.rebuildCargoVisuals(state);
  }

  function jumpPlayer(){
    if(!state || state.mode !== 'playing') return;
    if(state.onGround){
      state.playerVy = 9.5;
      state.onGround = false;
      XM_AUDIO.playJump();
    }
  }

  function toggleDrive(){
    if(!state || state.mode !== 'playing') return;
    if(!state.truckDriving){
      if(!state.touchingTruck){
        toast('Hãy chạm vào xe bán tải để mở nút CHẠY XE!', 'info');
        return;
      }
      if(!state.onBed){
        hSay('H: "Nhảy lên đứng sau cốp xe bán tải rồi bấm CHẠY XE nhé!"', 4.0);
        toast('Hãy nhảy lên đứng sau cốp xe bán tải trước!', 'gold');
        var jBtn = $('btn-jump');
        if(jBtn){ jBtn.classList.add('need'); setTimeout(function(){ jBtn.classList.remove('need'); }, 1400); }
        return;
      }
      if(state.fuel <= 0){
        hSay('H: "Hết xăng rồi bạn ơi! Đổ xăng [F] hoặc tìm quanh trạm!"', 4.5);
        toast('Hết xăng! Hãy đổ bình xăng dự phòng.', 'danger');
        return;
      }
    }
    state.truckDriving = !state.truckDriving;
    XM_AUDIO.playHorn();
    if(state.truckDriving){
      hSay('H: "Bám chắc sau cốp xe nhé, xuất phát!"', 3.2);
    } else {
      hSay('H: "Đã phanh dừng! Nhảy xuống gom đồ đi!"', 3.2);
    }
  }

  // === UPGRADE MODAL ===
  function openUpgrade(){
    if(state.mode === 'upgrade'){ state.mode = 'playing'; $('upgrade-modal').style.display = 'none'; return; }
    if(state.mode !== 'playing') return;
    state.mode = 'upgrade';
    if(document.pointerLockElement) document.exitPointerLock();
    renderUpgradeModal();
    $('upgrade-modal').style.display = 'flex';
  }

  function renderUpgradeModal(){
    $('upg-gold').textContent = state.gold;
    var items = [
      { key: 'ram',    title: 'Giáp Mũi Xe Có Gai', desc: '+80 Máu xe · Húc chết quỷ ngay trên đường!', cost: 80 },
      { key: 'turret', title: 'Súng Máy Tự Động Trên Nóc', desc: 'Tự động khóa mục tiêu & bắn quỷ bám đuôi xe!', cost: 130 },
      { key: 'turbo',  title: 'Động Cơ Turbo', desc: '+35% tốc độ xe · Tiết kiệm 25% xăng!', cost: 100 },
      { key: 'tank',   title: 'Bình Xăng Phụ', desc: '+60 Xăng tối đa · Đổ đầy thêm 50 xăng!', cost: 70 }
    ];
    var html = '';
    items.forEach(function(it){
      var owned = state.upgrades[it.key];
      html += '<div class="upg-card' + (owned ? ' owned' : '') + '">'
        + '<div><b>' + it.title + '</b><p>' + it.desc + '</p></div>'
        + (owned
          ? '<span class="upg-badge">ĐÃ LẮP</span>'
          : '<button class="btn-buy" data-upg="' + it.key + '" data-cost="' + it.cost + '"' + (state.gold < it.cost ? ' disabled' : '') + '>' + it.cost + ' Vàng</button>')
        + '</div>';
    });
    // Quick repair & ammo pack
    html += '<div class="upg-card"><div><b>Sửa chữa xe bán tải</b><p>Hồi phục +60 Máu xe ngay lập tức</p></div>'
      + '<button class="btn-buy" data-upg="repair" data-cost="35"' + (state.gold < 35 ? ' disabled' : '') + '>35 Vàng</button></div>';
    html += '<div class="upg-card"><div><b>Mua hòm đạn lớn</b><p>+32 viên đạn dự trữ</p></div>'
      + '<button class="btn-buy" data-upg="ammo" data-cost="30"' + (state.gold < 30 ? ' disabled' : '') + '>30 Vàng</button></div>';
    $('upg-list').innerHTML = html;
    $('upg-list').querySelectorAll('.btn-buy').forEach(function(b){
      b.onclick = function(){
        var k = b.getAttribute('data-upg');
        var c = parseInt(b.getAttribute('data-cost'), 10);
        if(state.gold < c) return;
        state.gold -= c;
        XM_AUDIO.playLoot();
        if(k === 'repair'){ state.truckHp = Math.min(state.truckMaxHp, state.truckHp + 60); }
        else if(k === 'ammo'){ state.reserveAmmo += 32; truck.rebuildCargoVisuals(state); }
        else {
          state.upgrades[k] = true;
          if(k === 'ram'){ state.truckMaxHp += 80; state.truckHp += 80; truck.spikeGroup.visible = true; hSay('H: "Mũi xe lắp gai rồi! Quỷ tới là húc bay!"', 4); }
          if(k === 'turret'){ truck.turretGroup.visible = true; hSay('H: "Súng nóc sẵn sàng! Để nó yểm trợ!"', 4); }
          if(k === 'tank'){ state.maxFuel += 60; state.fuel = Math.min(state.maxFuel, state.fuel + 50); }
          if(k === 'turbo'){ hSay('H: "Turbo bật rồi, nghe tiếng máy đã chưa!"', 4); }
        }
        renderUpgradeModal();
      };
    });
  }

  // === DYNAMIC DAY -> SUNSET -> NIGHT LIGHTING ===
  function updateAtmosphere(){
    var t = Math.min(1, state.dist / ROUTE_LEN);
    // 0.0 -> 0.45 Day, 0.45 -> 0.72 Sunset, 0.72 -> 1.0 Night/Blood Moon
    var sky, fogC, sunI, hemiI, winGlow, hlI;
    if(t < 0.45){
      var k = t / 0.45;
      sky = new THREE.Color(0x88b4d8).lerp(new THREE.Color(0xc98a5b), k * 0.45);
      sunI = 1.18 - k * 0.22; hemiI = 0.72 - k * 0.14; winGlow = 0.25 + k * 0.4; hlI = 0.6 + k * 0.8;
    } else if(t < 0.72){
      var k2 = (t - 0.45) / 0.27;
      sky = new THREE.Color(0xaa9378).lerp(new THREE.Color(0x281b2e), k2);
      sunI = 0.96 * (1 - k2 * 0.65); hemiI = 0.58 * (1 - k2 * 0.55); winGlow = 0.65 + k2 * 0.9; hlI = 1.4 + k2 * 2.2;
    } else {
      var k3 = (t - 0.72) / 0.28;
      sky = new THREE.Color(0x281b2e).lerp(new THREE.Color(0x160f1d), k3);
      sunI = 0.34; hemiI = 0.28; winGlow = 1.65; hlI = 3.6;
    }
    fogC = sky;
    scene.background.copy(sky);
    scene.fog.color.copy(fogC);
    scene.fog.density = t > 0.7 ? 0.0115 : 0.0078;
    sunLight.intensity = sunI;
    hemiLight.intensity = hemiI;
    truck.headlight.intensity = hlI;
    truck.rearLight.intensity = t > 0.6 ? 1.5 : 0.75;
    XM_HOUSES.setNightGlow(winGlow);
  }

  // === UPDATE LOOP ===
  function update(dt){
    animT += dt;
    player.headP.visible = (state.mode !== 'playing');
    if(state.mode === 'title'){
      titleAngle += dt * 0.22;
      var cx = Math.sin(titleAngle) * 11.5;
      var cz = Math.cos(titleAngle) * 11.5 + 1.0;
      camera.position.set(cx, 4.6, cz);
      camera.lookAt(0, 1.5, -1.2);
      return;
    }
    if(state.mode !== 'playing'){
      XM_AUDIO.updateEngine(0, false);
      return;
    }

    // Timers
    if(state.fireCd > 0) state.fireCd -= dt;
    if(state.swingTimer > 0) state.swingTimer -= dt;
    if(state.hurtFlash > 0) state.hurtFlash = Math.max(0, state.hurtFlash - dt * 2.2);
    if(state.hitMarker > 0) state.hitMarker = Math.max(0, state.hitMarker - dt);
    if(state.shake > 0) state.shake = Math.max(0, state.shake - dt * 0.8);
    if(hSayTimer > 0){ hSayTimer -= dt; if(hSayTimer <= 0) $('h-chat').classList.remove('show'); }

    if(state.reloadTimer > 0){
      state.reloadTimer -= dt;
      if(state.reloadTimer <= 0){
        var w = WEAPONS[state.weaponIdx];
        var need = w.mag - state.mag[state.weaponIdx];
        var take = Math.min(need, state.reserveAmmo);
        state.mag[state.weaponIdx] += take;
        state.reserveAmmo -= take;
        truck.rebuildCargoVisuals(state);
      }
    }

    if(firing) fireWeapon();

    // Truck movement (Companion H driving!)
    var maxSpd = state.upgrades.turbo ? 19.5 : 14.2;
    if(state.truckDriving && state.fuel > 0 && state.truckHp > 0 && state.dist < ROUTE_LEN){
      state.truckSpeed = Math.min(maxSpd, state.truckSpeed + dt * 7.2);
      var burnRate = state.upgrades.turbo ? 1.15 : 1.52;
      state.fuel = Math.max(0, state.fuel - dt * burnRate);
      if(state.fuel <= 18 && Math.random() < dt * 0.25) hSay('H: "Sắp hết xăng rồi! Tìm bình xăng hoặc nhấn [F]!"', 3.5);
      if(state.fuel <= 0){ state.truckDriving = false; hSay('H: "Chết máy vì hết xăng rồi!"', 4.5); }
    } else {
      state.truckSpeed = Math.max(0, state.truckSpeed - dt * 13.0);
    }

    var S = (truck && truck.scale) ? truck.scale : 1.38;
    var bedY = 0.875 * S;

    var dzTruck = state.truckSpeed * dt;
    state.truckZ -= dzTruck;
    state.dist = Math.min(ROUTE_LEN, -state.truckZ);
    truck.group.position.set(state.truckX, Math.sin(animT * 22) * (state.truckSpeed > 1 ? 0.018 : 0), state.truckZ);
    truck.brakeMat.color.setHex(state.truckDriving ? 0x551111 : 0xff2222);
    truck.wheels.forEach(function(wh){ wh.rotation.x -= state.truckSpeed * dt * 2.1; });
    XM_AUDIO.updateEngine(state.truckSpeed / maxSpd, state.truckSpeed > 0.5);

    // Carry player along if standing/jumping on the rigid truck
    if(state.onTruck && dzTruck > 0){
      state.worldZ -= dzTruck;
    } else if(!state.onTruck && dzTruck > 0){
      // Rigid front bumper pushes grounded player instead of clipping through
      var rxPush = state.worldX - state.truckX;
      var rzPush = state.worldZ - state.truckZ;
      if(Math.abs(rxPush) < 1.30 * S && rzPush < -2.2 * S && rzPush > -3.75 * S && state.playerY < bedY){
        state.worldZ = state.truckZ - 3.78 * S;
      }
    }

    // Move sun light with truck for consistent shadows
    sunLight.position.set(state.truckX + 28, 42, state.truckZ + 18);
    sunLight.target.position.set(state.truckX, 0, state.truckZ - 12);

    // Player movement (Keyboard WASD + Mobile Virtual Joystick)
    var fwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    var right = new THREE.Vector3(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
    var mv = new THREE.Vector3();
    if(keys['KeyW']) mv.add(fwd);
    if(keys['KeyS']) mv.sub(fwd);
    if(keys['KeyD']) mv.add(right);
    if(keys['KeyA']) mv.sub(right);
    if(Math.abs(joyInput.x) > 0.08 || Math.abs(joyInput.y) > 0.08){
      mv.addScaledVector(fwd, -joyInput.y);
      mv.addScaledVector(right, joyInput.x);
    }
    var joyMag = Math.hypot(joyInput.x, joyInput.y);
    var moving = mv.lengthSq() > 0.005;
    if(moving) mv.normalize();

    // Rigid collision check against houses, station buildings & truck body
    function isSolidBlocked(wx, wz, py){
      if(wx < -34 || wx > 34 || wz > 11.6) return true;
      for(var ci = 0; ci < housesCol.length; ci++){
        var hc = housesCol[ci];
        if(Math.abs(wx - hc.x) < hc.hw + 0.45 && Math.abs(wz - hc.z) < hc.hd + 0.45) return true;
      }
      var rx = wx - state.truckX;
      var rz = wz - state.truckZ;
      var pr = 0.36;
      // Lower truck chassis + front/sides are solid below cargo bed height
      if(Math.abs(rx) < 1.24 * S + pr && rz > -3.45 * S - pr && rz < 3.40 * S + pr){
        if(py < bedY - 0.32) return true;
      }
      // Left & Right cargo bed sidewalls are solid below rail top
      if(rz > 0.10 * S && rz < 3.42 * S){
        if((rx > -1.26 * S - pr && rx < -1.04 * S + pr) || (rx > 1.04 * S - pr && rx < 1.26 * S + pr)){
          if(py < 1.56 * S - 0.32) return true;
        }
      }
      // Cab bulkhead & cabin solid below cab roof
      if(Math.abs(rx) < 1.18 * S + pr && rz > -1.45 * S - pr && rz < 0.16 * S + pr){
        if(py < 2.20 * S - 0.32) return true;
      }
      // Front hood solid below hood height
      if(Math.abs(rx) < 1.18 * S + pr && rz > -3.45 * S - pr && rz <= -1.45 * S){
        if(py < 1.40 * S - 0.32) return true;
      }
      return false;
    }

    var isSprinting = !!(keys['ShiftLeft'] || keys['ShiftRight'] || state.sprintToggled);
    var wSpd = isSprinting ? 8.3 : 5.4;
    if(state.onTruck && state.onGround) wSpd = Math.min(wSpd, 4.6);
    var nx = state.worldX + mv.x * wSpd * dt;
    var nz = state.worldZ + mv.z * wSpd * dt;
    if(!isSolidBlocked(nx, nz, state.playerY)){
      state.worldX = nx; state.worldZ = nz;
    } else {
      if(!isSolidBlocked(nx, state.worldZ, state.playerY)) state.worldX = nx;
      if(!isSolidBlocked(state.worldX, nz, state.playerY)) state.worldZ = nz;
    }

    // Vertical Jump & Gravity against Ground + Rigid Truck Surfaces
    var prevY = state.playerY;
    state.playerVy -= 24.0 * dt;
    state.playerY += state.playerVy * dt;

    var rxNow = state.worldX - state.truckX;
    var rzNow = state.worldZ - state.truckZ;
    var supportY = 0;
    var truckSurfaceCandidates = [];
    // Open rear tailgate step
    if(Math.abs(rxNow) <= 1.20 * S && rzNow >= 3.32 * S && rzNow <= 4.18 * S){
      truckSurfaceCandidates.push(0.92);
    }
    // Spacious rear pickup cargo bed
    if(Math.abs(rxNow) <= 1.12 * S && rzNow >= 0.12 * S && rzNow <= 3.42 * S){
      truckSurfaceCandidates.push(bedY);
    }
    // Front hood
    if(Math.abs(rxNow) <= 1.14 * S && rzNow >= -3.38 * S && rzNow <= -1.42 * S){
      truckSurfaceCandidates.push(1.40 * S);
    }
    // Cab roof
    if(Math.abs(rxNow) <= 1.10 * S && rzNow >= -1.42 * S && rzNow <= 0.12 * S){
      truckSurfaceCandidates.push(2.22 * S);
    }
    for(var si = 0; si < truckSurfaceCandidates.length; si++){
      var sy = truckSurfaceCandidates[si];
      if(state.playerVy <= 0 && prevY >= sy - 0.36 && sy > supportY){
        supportY = sy;
      }
    }

    if(state.playerY <= supportY){
      state.playerY = supportY;
      state.playerVy = 0;
      state.onGround = true;
      state.onTruck = (supportY > 0.2);
    } else {
      state.onGround = false;
      // Preserve riding momentum while jumping inside/above the truck footprint
      if(state.onTruck && (Math.abs(rxNow) > 1.32 * S || rzNow < -3.6 * S || rzNow > 4.35 * S)){
        state.onTruck = false;
      }
    }

    // Touching & pickup-bed flags for dynamic CHẠY XE button
    var dxTouch = Math.max(0, Math.abs(rxNow) - 1.28 * S);
    var dzTouch = rzNow < -3.55 * S ? (-3.55 * S - rzNow) : (rzNow > 4.20 * S ? (rzNow - 4.20 * S) : 0);
    state.touchingTruck = state.onTruck || (Math.hypot(dxTouch, dzTouch) <= 0.85 && state.playerY < 3.6);
    state.onBed = state.onTruck && state.playerY >= 0.82 && rzNow >= 0.08 * S && rzNow <= 4.20 * S;

    player.g.position.set(state.worldX, state.playerY, state.worldZ);
    player.g.rotation.y = state.yaw + Math.PI;
    XM_PERSON.animateWalk(player, animT, moving && state.onGround, (isSprinting && moving) ? 1.58 : 1.12);
    // Aim arm pose
    if(state.swingTimer > 0){
      player.armR.rotation.x = -1.6 + (0.22 - state.swingTimer) * 9.5;
    } else {
      player.armR.rotation.x = -1.35 + state.pitch * 0.7;
      player.foreR.rotation.x = -0.18;
    }

    // Dynamic FOV boost while sprinting
    var targetFov = (isSprinting && moving) ? 73 : 68;
    if(Math.abs(camera.fov - targetFov) > 0.05){
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
      camera.updateProjectionMatrix();
    }

    // Camera (Commanding view over cab when standing on rear pickup bed, zero roll tilt!)
    var camY = state.playerY + (state.onTruck ? 1.88 : 1.70);
    var shakeX = (Math.random()-0.5) * state.shake;
    var shakeY = (Math.random()-0.5) * state.shake;
    camera.position.set(state.worldX + shakeX, camY + shakeY, state.worldZ);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = state.yaw;
    camera.rotation.x = state.pitch;
    camera.rotation.z = 0;

    // Stream chunks & update atmosphere
    manageChunks();
    updateAtmosphere();

    // Checkpoints
    for(var cpi = 1; cpi < CHECKPOINTS.length; cpi++){
      var cp = CHECKPOINTS[cpi];
      if(!state.triggeredCp[cpi] && state.dist >= cp.dist - 55){
        state.triggeredCp[cpi] = true;
        lastCheckpointIdx = cpi;
        hSay(cp.msg, 6.2);
        toast('📍 ' + cp.name, 'gold');
        if(cp.wave > 0) spawnWave(cp.wave, state.truckZ - 34, cp.brute, cp.boss);
      }
    }

    // Victory at Point B!
    if(state.dist >= ROUTE_LEN - 8){
      state.mode = 'victory';
      state.truckDriving = false;
      if(document.pointerLockElement) document.exitPointerLock();
      XM_AUDIO.playVictory();
      showEndScreen(true);
      return;
    }

    // Ambient demon spawns along the highway
    state.spawnTimer -= dt;
    if(state.spawnTimer <= 0 && demons.length < 18 && state.dist > 60 && state.dist < ROUTE_LEN - 120){
      var hard = state.dist / ROUTE_LEN;
      state.spawnTimer = 4.6 - hard * 1.9;
      var cnt = 2 + Math.floor(Math.random() * 2 + hard * 2);
      var zSp = state.truckZ - (state.truckDriving ? 48 : 30);
      spawnWave(cnt, zSp, Math.random() < hard * 0.25, false);
    }

    // Update Pickups (Real ground gravity + resting physics + manual pickup proximity)
    var bestPk = null;
    var bestPkDist = 2.85;
    for(var pi = pickups.length - 1; pi >= 0; pi--){
      var pk = pickups[pi];
      if(pk.taken) continue;
      if(!pk.settled){
        pk.vy -= 22.0 * dt;
        pk.x += pk.vx * dt;
        pk.z += pk.vz * dt;
        pk.y += pk.vy * dt;
        var damp = Math.max(0, 1 - 3.5 * dt);
        pk.vx *= damp;
        pk.vz *= damp;
        var floorY = getGroundY(pk.x, pk.z) + pk.restY;
        if(pk.y <= floorY){
          pk.y = floorY;
          if(Math.abs(pk.vy) > 1.3){
            pk.vy = -pk.vy * 0.28;
          } else {
            pk.vy = 0; pk.vx = 0; pk.vz = 0;
            pk.settled = true;
          }
        }
        pk.mesh.position.set(pk.x, pk.y, pk.z);
      }
      var distToPlayer = Math.hypot(pk.x - state.worldX, pk.z - state.worldZ);
      var dyPlayer = Math.abs(pk.y - (state.playerY + 0.35));
      if(distToPlayer < bestPkDist && dyPlayer < 1.85){
        bestPkDist = distToPlayer;
        bestPk = pk;
      }
    }
    state.nearestPickup = bestPk;
    for(var rpi = 0; rpi < pickups.length; rpi++){
      var rpk = pickups[rpi];
      var isBest = (rpk === bestPk);
      if(rpk.ringMat) rpk.ringMat.opacity = isBest ? 0.92 : 0.42;
      if(rpk.ring) rpk.ring.scale.setScalar(isBest ? (1.12 + Math.sin(animT * 7) * 0.08) : 1.0);
    }

    // Companion H auto-fire + Roof Auto-Turret
    state.hGunCd -= dt;
    if(state.hGunCd <= 0 && demons.length > 0){
      var nearH = findClosestDemon(state.truckX, state.truckZ - 0.8 * S, 24);
      if(nearH){
        state.hGunCd = 1.35;
        XM_AUDIO.playPistol();
        var fromH = new THREE.Vector3(state.truckX - 0.6 * S, 1.65 * S, state.truckZ - 0.6 * S);
        var toH = nearH.g.position.clone().add(new THREE.Vector3(0, 1.2, 0));
        addTracer(fromH, toH, 0x93c5fd);
        damageDemon(nearH, 16, toH);
      }
    }
    if(state.upgrades.turret){
      state.turretCd -= dt;
      var tTgt = findClosestDemon(state.truckX, state.truckZ, 32);
      if(tTgt){
        truck.turretHead.lookAt(tTgt.g.position.x, 2.7 * S, tTgt.g.position.z);
        if(state.turretCd <= 0){
          state.turretCd = 0.28;
          XM_AUDIO.playTurret();
          var fromT = new THREE.Vector3(state.truckX, 2.72 * S, state.truckZ + 0.5 * S);
          var toT = tTgt.g.position.clone().add(new THREE.Vector3(0, 1.2, 0));
          addTracer(fromT, toT, 0xfef08a);
          damageDemon(tTgt, 18, toT);
        }
      }
    }

    // Update Demons AI & Truck Ramming
    for(var di = demons.length - 1; di >= 0; di--){
      var d = demons[di];
      var targetX = state.onTruck ? state.truckX : state.worldX;
      var targetZ = state.onTruck ? state.truckZ + 1.8 * S : state.worldZ;
      var dx = targetX - d.g.position.x;
      var dz = targetZ - d.g.position.z;
      var dist = Math.hypot(dx, dz);

      // Remove demons left very far behind
      if(d.g.position.z - state.truckZ > 65){
        scene.remove(d.g); demons.splice(di, 1); continue;
      }

      // Truck front ram collision!
      var rdx = Math.abs(d.g.position.x - state.truckX);
      var rdz = d.g.position.z - (state.truckZ - 3.4 * S);
      if(state.truckSpeed > 6 && rdx < 1.85 * S && Math.abs(rdz) < 1.6 * S){
        var ramDmg = state.upgrades.ram ? 160 : 85;
        damageDemon(d, ramDmg, d.g.position.clone().add(new THREE.Vector3(0,1.0,0)));
        if(d.hp <= 0) continue;
      }

      // Move toward target
      if(dist > (d.demonType === 'spitter' ? 14 : 1.9)){
        var spd = d.speed;
        d.g.position.x += (dx / dist) * spd * dt;
        d.g.position.z += (dz / dist) * spd * dt;
        XM_PERSON.animateWalk(d, animT + di, true, spd / 4.2);
      } else {
        XM_PERSON.animateWalk(d, animT + di, false, 1);
      }
      d.g.rotation.y = Math.atan2(dx, dz);
      // Billboard health bar to camera
      if(d.hpBar){ d.hpBar.lookAt(camera.position); d.hpBarBg.lookAt(camera.position); }

      // Spitter ranged fireball
      if(d.demonType === 'spitter' && dist < 26){
        d.spitCd -= dt;
        if(d.spitCd <= 0){
          d.spitCd = 3.0;
          var fb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({color:0x38bdf8}));
          fb.position.set(d.g.position.x, 1.5, d.g.position.z);
          var dirF = new THREE.Vector3(dx, 0.2, dz).normalize();
          scene.add(fb);
          projectiles.push({ mesh: fb, vx: dirF.x * 16, vy: 0, vz: dirF.z * 16, dmg: d.dmg, life: 2.5 });
        }
      }

      // Melee attack
      d.atkCd -= dt;
      if(dist < (d.demonType === 'boss' ? 3.2 : 2.3) && d.atkCd <= 0){
        d.atkCd = 1.15;
        if(state.onTruck){
          state.truckHp = Math.max(0, state.truckHp - d.dmg * 0.7);
          state.playerHp = Math.max(0, state.playerHp - d.dmg * 0.45);
        } else {
          state.playerHp = Math.max(0, state.playerHp - d.dmg);
        }
        state.hurtFlash = 0.75;
        state.shake = Math.max(state.shake, 0.12);
        XM_AUDIO.playHurt();
      }
    }

    // Update enemy projectiles
    for(var pji = projectiles.length - 1; pji >= 0; pji--){
      var pj = projectiles[pji];
      pj.life -= dt;
      pj.mesh.position.x += pj.vx * dt;
      pj.mesh.position.z += pj.vz * dt;
      if(Math.hypot(pj.mesh.position.x - state.worldX, pj.mesh.position.z - state.worldZ) < 1.3){
        state.playerHp = Math.max(0, state.playerHp - pj.dmg);
        state.hurtFlash = 0.65;
        XM_AUDIO.playHurt();
        pj.life = 0;
      }
      if(pj.life <= 0){ scene.remove(pj.mesh); projectiles.splice(pji, 1); }
    }

    // Tracers & sparks
    for(var ti2 = tracers.length - 1; ti2 >= 0; ti2--){
      tracers[ti2].life -= dt;
      if(tracers[ti2].life <= 0){ scene.remove(tracers[ti2].line); tracers.splice(ti2, 1); }
    }
    for(var si2 = sparks.length - 1; si2 >= 0; si2--){
      var sp = sparks[si2];
      sp.life -= dt; sp.vy -= 14 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(0.05, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      if(sp.life <= 0){ scene.remove(sp.mesh); sparks.splice(si2, 1); }
    }

    // Check game over
    if(state.playerHp <= 0 || state.truckHp <= 0){
      state.mode = 'gameover';
      state.truckDriving = false;
      if(document.pointerLockElement) document.exitPointerLock();
      showEndScreen(false);
    }
  }

  function findClosestDemon(x, z, maxR){
    var best = null, bestD = maxR;
    for(var i = 0; i < demons.length; i++){
      var dm = demons[i];
      var d = Math.hypot(dm.g.position.x - x, dm.g.position.z - z);
      if(d < bestD){ bestD = d; best = dm; }
    }
    return best;
  }

  function updateHUD(){
    if(!state) return;
    var pct = Math.min(100, (state.dist / ROUTE_LEN) * 100);
    $('route-fill').style.width = pct.toFixed(1) + '%';
    $('route-truck').style.left = pct.toFixed(1) + '%';
    $('dist-text').textContent = Math.floor(state.dist) + ' / ' + ROUTE_LEN + 'm';
    $('zone-text').textContent = CHECKPOINTS[lastCheckpointIdx].name;
    $('time-badge').textContent = pct < 45 ? '☀ Ban ngày' : (pct < 72 ? '🌇 Hoàng hôn' : '☾ Đêm Quỷ');

    $('fuel-val').textContent = Math.round(state.fuel) + '/' + state.maxFuel;
    $('fuel-bar').style.width = Math.max(0, (state.fuel / state.maxFuel) * 100) + '%';
    $('truck-hp-val').textContent = Math.round(state.truckHp) + '/' + state.truckMaxHp;
    $('truck-hp-bar').style.width = Math.max(0, (state.truckHp / state.truckMaxHp) * 100) + '%';
    $('gold-val').textContent = state.gold;
    $('kill-val').textContent = state.kills;

    var hpPct = Math.max(0, (state.playerHp / state.playerMaxHp) * 100);
    $('hp-val').textContent = Math.round(state.playerHp) + '/' + state.playerMaxHp;
    $('hp-bar').style.width = hpPct + '%';
    if($('hp-val-top')) $('hp-val-top').textContent = Math.round(state.playerHp);
    if($('hp-bar-top')) $('hp-bar-top').style.width = hpPct + '%';

    var w = WEAPONS[state.weaponIdx];
    $('weapon-name').textContent = w.name;
    $('ammo-val').textContent = w.id === 'bat' ? '∞' : (state.mag[state.weaponIdx] + ' / ' + state.reserveAmmo);
    $('cargo-info').textContent = '⛽ ' + state.fuelCans + ' · ✚ ' + state.medkits;

    if($('heal-count')) $('heal-count').textContent = state.medkits;
    if($('refuel-count')) $('refuel-count').textContent = state.fuelCans;
    if($('btn-heal')){
      $('btn-heal').classList.toggle('need', state.playerHp < 60 && state.medkits > 0);
      $('btn-heal').disabled = state.medkits <= 0 || state.playerHp >= state.playerMaxHp;
    }
    if($('btn-refuel')){
      $('btn-refuel').classList.toggle('need', state.fuel < 30 && state.fuelCans > 0);
      $('btn-refuel').disabled = state.fuelCans <= 0 || state.fuel >= state.maxFuel - 2;
    }

    var showDriveBtn = !!(state.touchingTruck || state.truckDriving);
    $('btn-drive').style.display = showDriveBtn ? 'inline-flex' : 'none';
    $('btn-drive').textContent = state.truckDriving ? '🛑 DỪNG XE' : '🚚 CHẠY XE';
    $('btn-drive').classList.toggle('active', state.truckDriving);

    var pkBtn = $('btn-pickup');
    if(pkBtn){
      if(state.nearestPickup && state.mode === 'playing'){
        pkBtn.style.display = 'inline-flex';
        pkBtn.textContent = '✋ NHẶT: ' + state.nearestPickup.label + (isTouchDevice ? '' : ' [E]');
      } else {
        pkBtn.style.display = 'none';
      }
    }
    if($('btn-sprint')) $('btn-sprint').classList.toggle('active', !!state.sprintToggled);

    $('hurt-vignette').style.opacity = state.hurtFlash.toFixed(2);
    $('crosshair').classList.toggle('hit', state.hitMarker > 0);
  }

  function showEndScreen(win){
    var m = $('end-screen');
    m.style.display = 'flex';
    $('end-title').textContent = win ? '🎉 CHIẾN THẮNG! ĐÃ TỚI ĐIỂM B' : '💀 THẤT BẠI TRÊN ĐƯỜNG QUỶ';
    $('end-sub').textContent = win
      ? 'Bạn và H đã lái chiếc xe bán tải vượt qua 5.000m đầy ác quỷ tới Pháo Đài An Toàn!'
      : (state.truckHp <= 0 ? 'Xe bán tải của H đã bị bầy quỷ phá hủy...' : 'Bạn đã gục ngã giữa đường...');
    $('end-stats').textContent = 'Quãng đường: ' + Math.floor(state.dist) + 'm  ·  Quỷ đã hạ: ' + state.kills + '  ·  Vàng: ' + state.gold;
  }

  function setAimSensitivity(val){
    aimSens = Math.max(0.3, Math.min(2.5, parseFloat(val) || 1.0));
    try { localStorage.setItem('xm_aim_sens', aimSens.toFixed(1)); } catch(_){}
    if($('sens-slider')) $('sens-slider').value = aimSens.toFixed(1);
    if($('sens-val')) $('sens-val').textContent = aimSens.toFixed(1) + 'x';
    document.querySelectorAll('.sens-preset').forEach(function(b){
      var bv = parseFloat(b.getAttribute('data-sens'));
      b.classList.toggle('active', Math.abs(bv - aimSens) < 0.06);
    });
  }

  function openSettings(fromTitle){
    var modal = $('settings-modal');
    if(!modal) return;
    if(state && state.mode === 'settings'){
      modal.style.display = 'none';
      state.mode = settingsReturnMode || 'title';
      return;
    }
    if(!state) return;
    settingsReturnMode = fromTitle ? 'title' : (state.mode === 'upgrade' ? 'playing' : state.mode);
    if($('upgrade-modal')) $('upgrade-modal').style.display = 'none';
    state.mode = 'settings';
    if(document.pointerLockElement) document.exitPointerLock();
    setAimSensitivity(aimSens);
    syncFullscreenUI();
    modal.style.display = 'flex';
  }

  function getFullscreenElement(){
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function isFullscreenActive(){
    return !!getFullscreenElement() || document.body.classList.contains('immersive-fs');
  }

  function syncFullscreenUI(){
    var active = isFullscreenActive();
    if($('btn-fullscreen')){
      $('btn-fullscreen').textContent = active ? '🗗 Thoát' : '⛶ Full';
      $('btn-fullscreen').classList.toggle('active', active);
    }
    if($('btn-title-fs')) $('btn-title-fs').textContent = active ? '🗗 Thoát toàn màn hình' : '⛶ Toàn màn hình';
    if($('btn-settings-fs')) $('btn-settings-fs').textContent = active ? '🗗 Thoát toàn màn hình' : '⛶ Toàn màn hình';
  }

  function tryLandscapeFullscreen(){
    try {
      var docEl = document.documentElement;
      if(!getFullscreenElement()){
        var req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
        if(req){
          var p = req.call(docEl, { navigationUI: 'hide' });
          if(p && p.then) p.then(syncFullscreenUI).catch(function(){});
        }
      }
      if(screen.orientation && screen.orientation.lock){
        var lp = screen.orientation.lock('landscape');
        if(lp && lp.catch) lp.catch(function(){});
      }
    } catch(_){}
    setTimeout(onResize, 120);
  }

  function toggleFullscreen(){
    try {
      if(getFullscreenElement()){
        document.body.classList.remove('immersive-fs');
        var ex = document.exitFullscreen || document.webkitExitFullscreen;
        if(ex){
          var p = ex.call(document);
          if(p && p.then) p.then(function(){ syncFullscreenUI(); setTimeout(onResize, 120); }).catch(syncFullscreenUI);
        } else {
          syncFullscreenUI();
        }
      } else {
        var docEl = document.documentElement;
        var req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
        if(!req){
          document.body.classList.toggle('immersive-fs');
          syncFullscreenUI();
          onResize();
          toast('Đã bật chế độ toàn khung hình!', 'info');
          return;
        }
        var pr = req.call(docEl, { navigationUI: 'hide' });
        if(pr && pr.then){
          pr.then(function(){
            document.body.classList.add('immersive-fs');
            syncFullscreenUI();
            if(screen.orientation && screen.orientation.lock){
              screen.orientation.lock('landscape').catch(function(){});
            }
            setTimeout(onResize, 120);
          }).catch(function(){
            document.body.classList.toggle('immersive-fs');
            syncFullscreenUI();
            onResize();
            toast('Khung xem này hạn chế toàn màn hình hệ thống — hãy xoay ngang để chơi rộng nhất!', 'info');
          });
        }
      }
    } catch(_){
      document.body.classList.toggle('immersive-fs');
      syncFullscreenUI();
    }
  }

  function resetTouchControls(){
    joyInput.x = 0; joyInput.y = 0;
    joyTouchId = null; aimTouchId = null; fireTouchId = null;
    firing = false;
    var knob = $('joy-knob');
    if(knob) knob.style.transform = 'translate(0px, 0px)';
    var fireBtn = $('btn-fire');
    if(fireBtn) fireBtn.classList.remove('firing');
  }

  function startGame(){
    // Clear previous entities
    demons.forEach(function(d){ scene.remove(d.g); }); demons = [];
    projectiles.forEach(function(p){ scene.remove(p.mesh); }); projectiles = [];
    tracers.forEach(function(t){ scene.remove(t.line); }); tracers = [];
    sparks.forEach(function(s){ scene.remove(s.mesh); }); sparks = [];
    Object.keys(chunks).forEach(function(k){ scene.remove(chunks[k].group); });
    chunks = {}; housesCol = []; pickups = [];

    state = resetState();
    lastCheckpointIdx = 0;
    state.mode = 'playing';
    resetTouchControls();
    truck.spikeGroup.visible = false;
    truck.turretGroup.visible = false;
    truck.group.position.set(0, 0, 0);
    truck.rebuildCargoVisuals(state);
    attachWeaponMesh();
    syncWeaponTabs();
    manageChunks();
    updateAtmosphere();

    // Starter demon scouts a bit down the road past the station gate
    spawnDemon('walker', -3.5, -52);
    spawnDemon('walker', 3.8, -62);

    $('title-screen').style.display = 'none';
    $('end-screen').style.display = 'none';
    $('upgrade-modal').style.display = 'none';
    if($('settings-modal')) $('settings-modal').style.display = 'none';
    if($('btn-pickup')) $('btn-pickup').style.display = 'none';
    if($('btn-sprint')) $('btn-sprint').classList.remove('active');
    $('hud').style.display = 'block';
    if(isTouchDevice){
      tryLandscapeFullscreen();
      hSay('H: "Bạn chỉ có gậy sắt! Lại gần đồ để bấm NHẶT súng, rồi nhảy lên cốp xe!"', 6.5);
    } else {
      hSay('H: "Bạn mới có gậy sắt — nhấn [E] nhặt súng quanh trạm rồi nhảy lên cốp xe [G]!"', 6.5);
    }
    XM_AUDIO.playHorn();
  }

  function loop(now){
    requestAnimationFrame(loop);
    var dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    if(state){
      update(dt);
      updateHUD();
    }
    renderer.render(scene, camera);
  }

  function enableTouchMode(){
    isTouchDevice = true;
    document.body.classList.add('touch-mode');
    if(!portraitDismissed) document.body.classList.add('portrait-guard');
  }

  function bindTouchControls(){
    var joyZone = $('joy-zone');
    var joyKnob = $('joy-knob');

    function updateJoy(touch){
      var dx = touch.clientX - joyCenter.x;
      var dy = touch.clientY - joyCenter.y;
      var dist = Math.hypot(dx, dy);
      var maxR = joyCenter.maxR;
      if(dist > maxR){
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      joyInput.x = dx / maxR;
      joyInput.y = dy / maxR;
      if(joyKnob) joyKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px)';
    }

    if(joyZone){
      joyZone.addEventListener('touchstart', function(e){
        e.preventDefault(); e.stopPropagation();
        enableTouchMode();
        if(!state || state.mode !== 'playing' || joyTouchId !== null) return;
        var t = e.changedTouches[0];
        var rect = joyZone.getBoundingClientRect();
        joyCenter.x = rect.left + rect.width / 2;
        joyCenter.y = rect.top + rect.height / 2;
        joyCenter.maxR = Math.max(30, rect.width * 0.34);
        joyTouchId = t.identifier;
        updateJoy(t);
      }, { passive: false });

      joyZone.addEventListener('touchmove', function(e){
        e.preventDefault(); e.stopPropagation();
        if(joyTouchId === null) return;
        for(var i = 0; i < e.changedTouches.length; i++){
          if(e.changedTouches[i].identifier === joyTouchId){
            updateJoy(e.changedTouches[i]);
            break;
          }
        }
      }, { passive: false });

      var endJoy = function(e){
        for(var i = 0; i < e.changedTouches.length; i++){
          if(e.changedTouches[i].identifier === joyTouchId){
            joyTouchId = null;
            joyInput.x = 0; joyInput.y = 0;
            if(joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
            break;
          }
        }
      };
      joyZone.addEventListener('touchend', endJoy, { passive: false });
      joyZone.addEventListener('touchcancel', endJoy, { passive: false });
    }

    // Fire button (tap/hold to shoot + drag to micro-aim simultaneously!)
    var fireBtn = $('btn-fire');
    if(fireBtn){
      fireBtn.addEventListener('touchstart', function(e){
        e.preventDefault(); e.stopPropagation();
        enableTouchMode();
        if(!state || state.mode !== 'playing') return;
        var t = e.changedTouches[0];
        fireTouchId = t.identifier;
        fireLast.x = t.clientX; fireLast.y = t.clientY;
        firing = true;
        fireBtn.classList.add('firing');
        fireWeapon();
      }, { passive: false });

      fireBtn.addEventListener('touchmove', function(e){
        e.preventDefault(); e.stopPropagation();
        if(!state || state.mode !== 'playing' || fireTouchId === null) return;
        for(var i = 0; i < e.changedTouches.length; i++){
          var t = e.changedTouches[i];
          if(t.identifier === fireTouchId){
            state.yaw -= (t.clientX - fireLast.x) * 0.0046 * aimSens;
            state.pitch = Math.max(-0.65, Math.min(0.65, state.pitch - (t.clientY - fireLast.y) * 0.0038 * aimSens));
            fireLast.x = t.clientX; fireLast.y = t.clientY;
            break;
          }
        }
      }, { passive: false });

      var endFire = function(e){
        for(var i = 0; i < e.changedTouches.length; i++){
          if(e.changedTouches[i].identifier === fireTouchId){
            fireTouchId = null;
            firing = false;
            fireBtn.classList.remove('firing');
            break;
          }
        }
      };
      fireBtn.addEventListener('touchend', endFire, { passive: false });
      fireBtn.addEventListener('touchcancel', endFire, { passive: false });
    }

    // Jump, Sprint, Reload, Pickup touch buttons
    var jumpBtn = $('btn-jump');
    if(jumpBtn){
      jumpBtn.addEventListener('touchstart', function(e){
        e.preventDefault(); e.stopPropagation();
        enableTouchMode();
        jumpPlayer();
      }, { passive: false });
      jumpBtn.onclick = jumpPlayer;
    }

    var sprintBtn = $('btn-sprint');
    if(sprintBtn){
      sprintBtn.addEventListener('touchstart', function(e){
        e.preventDefault(); e.stopPropagation();
        enableTouchMode();
        toggleSprint();
      }, { passive: false });
      sprintBtn.onclick = toggleSprint;
    }

    var pickupBtn = $('btn-pickup');
    if(pickupBtn){
      pickupBtn.addEventListener('touchstart', function(e){
        e.preventDefault(); e.stopPropagation();
        pickupNearestItem();
      }, { passive: false });
      pickupBtn.onclick = pickupNearestItem;
    }

    var reloadBtn = $('btn-reload');
    if(reloadBtn){
      reloadBtn.addEventListener('touchstart', function(e){
        e.preventDefault(); e.stopPropagation();
        if(state && state.mode === 'playing') startReload();
      }, { passive: false });
      reloadBtn.onclick = function(){ if(state && state.mode === 'playing') startReload(); };
    }

    // Screen drag aiming (anywhere on canvas / open screen)
    var cv = $('game-canvas');
    cv.addEventListener('touchstart', function(e){
      enableTouchMode();
      if(!state || state.mode !== 'playing') return;
      e.preventDefault();
      if(aimTouchId === null){
        var t = e.changedTouches[0];
        aimTouchId = t.identifier;
        aimLast.x = t.clientX; aimLast.y = t.clientY;
      }
    }, { passive: false });

    window.addEventListener('touchmove', function(e){
      if(!state || state.mode !== 'playing' || aimTouchId === null) return;
      for(var i = 0; i < e.changedTouches.length; i++){
        var t = e.changedTouches[i];
        if(t.identifier === aimTouchId){
          e.preventDefault();
          state.yaw -= (t.clientX - aimLast.x) * 0.0052 * aimSens;
          state.pitch = Math.max(-0.65, Math.min(0.65, state.pitch - (t.clientY - aimLast.y) * 0.0042 * aimSens));
          aimLast.x = t.clientX; aimLast.y = t.clientY;
          break;
        }
      }
    }, { passive: false });

    var endAim = function(e){
      for(var i = 0; i < e.changedTouches.length; i++){
        if(e.changedTouches[i].identifier === aimTouchId){
          aimTouchId = null;
          break;
        }
      }
    };
    window.addEventListener('touchend', endAim, { passive: false });
    window.addEventListener('touchcancel', endAim, { passive: false });
  }

  var lastTouchTime = 0;

  function bindInputs(){
    if(isTouchDevice) enableTouchMode();

    window.addEventListener('touchstart', function(){
      lastTouchTime = Date.now();
      if(!isTouchDevice) enableTouchMode();
    }, { passive: true });

    window.addEventListener('keydown', function(e){
      if(e.repeat) return;
      keys[e.code] = true;
      if(!state || state.mode !== 'playing'){
        if(e.code === 'Escape' && state && state.mode === 'upgrade') openUpgrade();
        else if(e.code === 'Escape' && state && state.mode === 'settings') openSettings();
        return;
      }
      if(e.code === 'Space'){ e.preventDefault(); jumpPlayer(); }
      else if(e.code === 'KeyE') pickupNearestItem();
      else if(e.code === 'KeyG') toggleDrive();
      else if(e.code === 'KeyR') startReload();
      else if(e.code === 'KeyQ') useMedkit();
      else if(e.code === 'KeyF') refuelTruck();
      else if(e.code === 'KeyU') openUpgrade();
      else if(e.code === 'Digit1') switchWeapon(0);
      else if(e.code === 'Digit2') switchWeapon(1);
      else if(e.code === 'Digit3') switchWeapon(2);
    });
    window.addEventListener('keyup', function(e){ keys[e.code] = false; });

    var cv = $('game-canvas');
    cv.addEventListener('mousedown', function(e){
      if(Date.now() - lastTouchTime < 700) return;
      if(!state || state.mode !== 'playing') return;
      if(e.button === 0){
        firing = true;
        fireWeapon();
      }
      isDragging = true;
      lastMouse.x = e.clientX; lastMouse.y = e.clientY;
      // Optional pointer lock for smooth FPS aiming on desktop
      if(cv.requestPointerLock && document.pointerLockElement !== cv){
        try { cv.requestPointerLock(); } catch(_){}
      }
    });
    window.addEventListener('mouseup', function(){ firing = false; isDragging = false; });
    document.addEventListener('pointerlockchange', function(){
      mouseLocked = (document.pointerLockElement === cv);
    });
    window.addEventListener('mousemove', function(e){
      if(!state || state.mode !== 'playing') return;
      if(mouseLocked){
        state.yaw -= e.movementX * 0.0024 * aimSens;
        state.pitch = Math.max(-0.65, Math.min(0.65, state.pitch - e.movementY * 0.0022 * aimSens));
      } else if(isDragging){
        state.yaw -= (e.clientX - lastMouse.x) * 0.0055 * aimSens;
        state.pitch = Math.max(-0.65, Math.min(0.65, state.pitch - (e.clientY - lastMouse.y) * 0.0045 * aimSens));
        lastMouse.x = e.clientX; lastMouse.y = e.clientY;
      }
    });
    window.addEventListener('wheel', function(e){
      if(!state || state.mode !== 'playing') return;
      var step = e.deltaY > 0 ? 1 : -1;
      for(var k = 1; k <= WEAPONS.length; k++){
        var cand = (state.weaponIdx + step * k + WEAPONS.length * 2) % WEAPONS.length;
        if(state.unlockedWeapons[WEAPONS[cand].id]){
          switchWeapon(cand);
          break;
        }
      }
    });

    bindTouchControls();

    // Weapon quick-switch tabs
    document.querySelectorAll('.wp-tab').forEach(function(tab){
      tab.addEventListener('touchstart', function(e){ e.stopPropagation(); }, { passive: true });
      tab.onclick = function(e){
        e.stopPropagation();
        if(!state || state.mode !== 'playing') return;
        switchWeapon(parseInt(tab.getAttribute('data-wp'), 10));
      };
    });

    $('btn-play').onclick = startGame;
    $('btn-retry').onclick = startGame;
    $('btn-drive').onclick = toggleDrive;
    $('btn-upgrade').onclick = openUpgrade;
    $('btn-close-upg').onclick = openUpgrade;
    if($('btn-heal')) $('btn-heal').onclick = useMedkit;
    if($('btn-refuel')) $('btn-refuel').onclick = refuelTruck;
    if($('btn-fullscreen')) $('btn-fullscreen').onclick = toggleFullscreen;
    if($('btn-title-fs')) $('btn-title-fs').onclick = toggleFullscreen;
    if($('btn-settings-fs')) $('btn-settings-fs').onclick = toggleFullscreen;
    if($('btn-settings')) $('btn-settings').onclick = function(){ openSettings(false); };
    if($('btn-title-sens')) $('btn-title-sens').onclick = function(){ openSettings(true); };
    if($('btn-close-settings')) $('btn-close-settings').onclick = function(){ openSettings(); };
    if($('sens-slider')){
      $('sens-slider').oninput = function(){ setAimSensitivity(this.value); };
    }
    document.querySelectorAll('.sens-preset').forEach(function(btn){
      btn.onclick = function(){ setAimSensitivity(btn.getAttribute('data-sens')); };
    });
    setAimSensitivity(aimSens);
    syncFullscreenUI();

    document.addEventListener('fullscreenchange', syncFullscreenUI);
    document.addEventListener('webkitfullscreenchange', syncFullscreenUI);
    if($('btn-dismiss-rotate')){
      $('btn-dismiss-rotate').onclick = function(){
        portraitDismissed = true;
        document.body.classList.remove('portrait-guard');
      };
    }
    $('btn-mute').onclick = function(){
      var m = XM_AUDIO.toggleMute();
      $('btn-mute').textContent = m ? '🔇' : '🔊';
    };

    window.addEventListener('orientationchange', function(){
      onResize();
      setTimeout(onResize, 120);
    });
    document.addEventListener('contextmenu', function(e){
      if(isTouchDevice) e.preventDefault();
    });
  }

  window.addEventListener('DOMContentLoaded', function(){
    state = resetState();
    initThree();
    manageChunks();
    updateAtmosphere();
    bindInputs();
    lastTime = performance.now();
    requestAnimationFrame(loop);
  });
})();
