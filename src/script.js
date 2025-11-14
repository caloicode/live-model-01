// src/script.js
import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import GUI from "lil-gui";

/**
 * Parameters (for GUI)
 */
const params = {
  // Scene
  backgroundColor: "#f3f3f6", // subtle grayish white

  // Camera
  cameraX: -150,
  cameraY: -16,
  cameraZ: 377,

  // Light
  lightX: -26,
  lightY: 0,
  lightZ: 8.3,
  lightIntensity: 1.3,
};

/**
 * Canvas
 */
const canvas = document.querySelector("canvas.webgl");

/**
 * Scene
 */
const scene = new THREE.Scene();

/**
 * Lights
 */
// Soft sky/ground fill
const hemiLight = new THREE.HemisphereLight(0xffffff, 0xaaaaaa, 0.5);
scene.add(hemiLight);

// Main sun-like light
const directionalLight = new THREE.DirectionalLight(
  0xffffff,
  params.lightIntensity
);
directionalLight.position.set(params.lightX, params.lightY, params.lightZ);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.set(2048, 2048);

// Shadow camera area (large enough for your bldg ~20x40x30)
const shadowCam = directionalLight.shadow.camera;
shadowCam.near = 1;
shadowCam.far = 200;
shadowCam.left = -100;
shadowCam.right = 100;
shadowCam.top = 100;
shadowCam.bottom = -100;

// Make sure the light points to the center (0,0,0) by default
directionalLight.target.position.set(0, 0, 0);
scene.add(directionalLight.target);
scene.add(directionalLight);

/**
 * Ground plane (bigger, for nice contact shadows)
 */
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({
    color: 0xe0e0e5,
    roughness: 1,
    metalness: 0,
  })
);
ground.rotation.x = -Math.PI * 0.5;
ground.position.y = 0;
ground.receiveShadow = true;
scene.add(ground);

/**
 * Sizes
 */
const sizes = {
  width: window.innerWidth,
  height: window.innerHeight,
};

/**
 * Camera
 */
const camera = new THREE.PerspectiveCamera(
  50,
  sizes.width / sizes.height,
  0.1,
  500
);
camera.position.set(params.cameraX, params.cameraY, params.cameraZ);
scene.add(camera);

/**
 * Renderer
 */
const renderer = new THREE.WebGLRenderer({
  canvas: canvas,
  antialias: true,
});
renderer.setSize(sizes.width, sizes.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(params.backgroundColor);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// Modern color + tone mapping
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

// Keep body background in sync (in case canvas doesn’t cover 100%)
document.body.style.backgroundColor = params.backgroundColor;

/**
 * Controls
 */
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

/**
 * GUI
 */
const gui = new GUI();

// Background
gui
  .addColor(params, "backgroundColor")
  .name("Background")
  .onChange(() => {
    renderer.setClearColor(params.backgroundColor);
    document.body.style.backgroundColor = params.backgroundColor;
  });

// Camera controls
const cameraFolder = gui.addFolder("Camera");
const updateCameraFromParams = () => {
  camera.position.set(params.cameraX, params.cameraY, params.cameraZ);
  camera.updateProjectionMatrix();
  controls.update();
};
cameraFolder
  .add(params, "cameraX", -500, 500, 0.1)
  .name("X")
  .onChange(updateCameraFromParams);
cameraFolder
  .add(params, "cameraY", -500, 500, 0.1)
  .name("Y")
  .onChange(updateCameraFromParams);
cameraFolder
  .add(params, "cameraZ", -500, 500, 0.1)
  .name("Z")
  .onChange(updateCameraFromParams);

// Light controls
const lightFolder = gui.addFolder("Light");
const updateLightFromParams = () => {
  directionalLight.position.set(params.lightX, params.lightY, params.lightZ);
  directionalLight.intensity = params.lightIntensity;
  directionalLight.target.updateMatrixWorld();
};
lightFolder
  .add(params, "lightX", -200, 200, 0.1)
  .name("X")
  .onChange(updateLightFromParams);
lightFolder
  .add(params, "lightY", 0, 1000, 0.1)
  .name("Y")
  .onChange(updateLightFromParams);
lightFolder
  .add(params, "lightZ", -200, 200, 0.1)
  .name("Z")
  .onChange(updateLightFromParams);
lightFolder
  .add(params, "lightIntensity", 0, 3, 0.01)
  .name("Intensity")
  .onChange(updateLightFromParams);

/**
 * GLTF Loader
 */
const gltfLoader = new GLTFLoader();
let loadedModel = null;

gltfLoader.load(
  "/models/model.glb", // from static/models/model.glb
  (gltf) => {
    loadedModel = gltf.scene;

    loadedModel.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material && child.material.map) {
          child.material.map.anisotropy = 4;
        }
      }
    });

    scene.add(loadedModel);

    // Frame camera & ground to the model
    // --- Compute bounding box and center ---
    const box = new THREE.Box3().setFromObject(loadedModel);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    // --- Recenter model so its center sits at the world origin (0, 0, 0) ---
    loadedModel.position.x += -center.x;
    loadedModel.position.y += -center.y;
    loadedModel.position.z += -center.z;

    // After moving it, recompute box & center (center should now be near 0,0,0)
    box.setFromObject(loadedModel);
    box.getSize(size);
    box.getCenter(center);

    // Put ground at model base (since center ~ 0, bottom is at -size.y/2)
    ground.position.y = center.y - size.y / 2; // effectively -size.y / 2

    // Frame camera based on recentered model
    const maxSize = Math.max(size.x, size.y, size.z);
    const fitDistance = maxSize * 1.5;

    // camera.position.set(
    //   center.x + fitDistance,
    //   center.y + fitDistance * 0.75,
    //   center.z + fitDistance
    // );

    // camera.near = maxSize / 100;
    // camera.far = maxSize * 10;
    // camera.updateProjectionMatrix();

    // controls.target.copy(center);
    // controls.update();

    // // Sync params with actual camera after framing
    // params.cameraX = camera.position.x;
    // params.cameraY = camera.position.y;
    // params.cameraZ = camera.position.z;
    // cameraFolder.controllers.forEach((c) => c.updateDisplay());

    console.log("Model loaded. Size:", size, "Center:", center);
  },
  (progress) => {
    const ratio = progress.total ? (progress.loaded / progress.total) * 100 : 0;
    console.log(`Model loading: ${ratio.toFixed(1)}%`);
  },
  (error) => {
    console.error("Error loading model.glb", error);
  }
);

/**
 * Resize
 */
window.addEventListener("resize", () => {
  sizes.width = window.innerWidth;
  sizes.height = window.innerHeight;

  camera.aspect = sizes.width / sizes.height;
  camera.updateProjectionMatrix();

  renderer.setSize(sizes.width, sizes.height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

/**
 * Animation loop
 */
const clock = new THREE.Clock();

const tick = () => {
  const elapsedTime = clock.getElapsedTime();

  // Optional: VERY subtle rotation to show model (you can remove this)
  if (loadedModel) {
    // loadedModel.rotation.y = elapsedTime * 0.02;
  }

  controls.update();
  renderer.render(scene, camera);
  window.requestAnimationFrame(tick);
};

tick();
