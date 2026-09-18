import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const isRouteTwo = () => document.body?.classList.contains('route-2') ?? false;
const isRouteThree = () => document.body?.classList.contains('route-3') ?? false;
const isRouteFour = () => document.body?.classList.contains('route-4') ?? false;
// V5 reuses V3's composition/fragment rig, but owns its atmosphere and palette.
const isRouteFive = () => document.body?.classList.contains('route-5') ?? false;
const isRouteSix = () => document.body?.classList.contains('route-6') ?? false;
const isRouteSeven = () => document.body?.classList.contains('route-7') ?? false;
const usesFragmentSculpture = () => isRouteThree() || isRouteFour() || isRouteSix() || isRouteSeven();

// --- Глобальные переменные сцены ---
const canvas = document.querySelector('#webgl');
let scene, camera, renderer;
let gltfModel; // Ссылка на модель статуи
let modelPivot; // Ссылка на группу-пивот для идеального вращения от курсора
let mixer;
const clock = new THREE.Clock();
let currentScroll = 0; // Накопленный сглаженный скролл для лерпинга
let scrollTop = 0;
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let prefersReducedMotion = reducedMotionQuery.matches;
// A camada 3D so precisa desenhar enquanto o trilho ou o closing frame estao
// em cena. Antes o loop desenhava 103 draws/frame no fim da pagina, com a
// secao ha muito fora de vista.
let cinematicOnScreen = true;
let lastImmersionRadius = null;
let lastImmersionInset = null;
let lastProfessionalOpacity = null;
// --- Transição de estilhaçamento (V3): o próprio modelo 3D é decomposto em
// cacos reais de geometria (não um efeito de tela) que voam para fora,
// enquanto um caco-herói recebe um hiper zoom e lava para branco, revelando
// a camada institucional. Existe nas rotas V3 e V4 (ver buildShatterFragments).
let shatterReady = false;
let shatterFragmentsVisible = false;
const shatterMeshGroups = []; // um Group por mesh original, espelha sua transform
const shatterOriginalMeshes = []; // meshes originais, ocultados quando os cacos aparecem
const shatterFragments = []; // { mesh, material, basePosition, dir, spin, distance, isHero, baseColor, baseEmissive }
const SHATTER_WHITE = new THREE.Color('#ffffff');
// Entrada cinematográfica: os mesmos cacos usados na explosão começam
// espalhados e se remontam por tempo, enquanto o texto faz o reveal inicial.
let introAssemblyActive = false;
let introAssemblyElapsed = 0;
const INTRO_ASSEMBLY_DURATION = 1.65;
const INTRO_ASSEMBLY_BEZIER = { x1: 0.18, y1: 0.9, x2: 0.22, y2: 1 };
const INTRO_ASSEMBLY_INITIAL_OPACITY = 0;
// Montagem de retorno: ao entrar no closing frame, a Justiça volta a ser
// construída pelos mesmos cacos reais usados na transição da segunda camada.
// É uma animação temporal, não ligada diretamente à velocidade do scroll, para
// que um salto rápido até o fechamento ainda revele a montagem completa.
let exitAssemblyActive = false;
let exitAssemblyStarted = false;
let exitAssemblyElapsed = 0;
const EXIT_ASSEMBLY_DURATION = 1.8;
const EXIT_ASSEMBLY_BEZIER = { x1: 0.18, y1: 0.9, x2: 0.22, y2: 1 };
const EXIT_ASSEMBLY_INITIAL_OPACITY = 0.08;
const SPARK_OPACITY = 0.85;
let introSequenceReady = false;
const introPendingSlideStates = [true, false, false, false];
let introPendingSlide2ImageActive = false;
const MODEL_BASE_Y = -0.58;
let hasPrecisePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
let warmHoverTarget = 0;
let warmHoverValue = 0;
let modelHoverTarget = 0;
let modelHoverValue = 0;
const modelHoverPoint = new THREE.Vector3();
const modelHoverPointTarget = new THREE.Vector3();
let modelHoverPending = false;
let modelHoverCooldown = 0;
let warmImageHoverActive = false;
const lightingRig = {};
const modelHoverUniform = { value: 0 };
const warmModelUniform = { value: 0 };
const hologramMaterials = new Set();
const modelRaycaster = new THREE.Raycaster();
const modelHoverSphere = new THREE.Sphere();
let modelHoverSphereRadius = 0;
const modelPointer = new THREE.Vector2();
const neutralLightColor = new THREE.Color('#ffffff');
const warmAmbientColor = new THREE.Color('#8d4b22');
const warmKeyColor = new THREE.Color('#ffd0a1');
const warmRimColor = new THREE.Color('#e38a4a');
const warmFillColor = new THREE.Color('#ffbd7a');
const neutralSparkColor = new THREE.Color('#ffffff');
const warmSparkColor = new THREE.Color('#f0a35b');
const crystalAmbientColor = new THREE.Color('#123b4d');
const crystalKeyColor = new THREE.Color('#bcefff');
const crystalRimColor = new THREE.Color('#45c8f2');
const crystalFillColor = new THREE.Color('#6fdcf5');
const crystalSparkColor = new THREE.Color('#b7f3ff');
const glassAmbientColor = new THREE.Color('#0f354a');
const glassKeyColor = new THREE.Color('#d0f8ff');
const glassRimColor = new THREE.Color('#6de2ff');
const glassFillColor = new THREE.Color('#8bdff2');
const glassSparkColor = new THREE.Color('#e2fbff');
const glassModelColor = new THREE.Color('#021d2a');
const neutralExposure = 1.0;
const warmExposure = 1.12;
const neutralModelColor = new THREE.Color('#dededb');
const bronzeModelColor = new THREE.Color(isRouteFour() ? '#9a4f28' : '#c1732f');
const bronzePatinaColor = new THREE.Color(isRouteFour() ? '#293a32' : '#173028');
const bronzeHighlightColor = new THREE.Color(isRouteFour() ? '#d99a62' : '#ffe3b8');
const bronzeModelRoughness = isRouteFour() ? 0.28 : 0.08;
const bronzeModelMetalness = isRouteFour() ? 0.78 : 0.92;
const dom = {
    cursorInner: null,
    cursorOuter: null,
    slides: [],
    slide2Image: null,
    professionalSections: null,
    cinematicTrack: null,
    closingStage: null,
    closingSlogan: null,
    fills: [],
    gridDots: []
};

// Geometria de layout medida fora do rAF. Nenhum getBoundingClientRect() pode
// acontecer dentro de animate(): isso forcaria um reflow sincrono por frame.
const metrics = {
    trackTop: 0,
    trackLength: 1,
    professionalTop: Infinity,
    closingTop: Infinity,
    closingHeight: 0,
    harveyImage: { left: 0, top: 0, right: 0, bottom: 0 }
};

function measureLayout() {
    const liveScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;

    // O trilho e a UNICA fonte da distancia de scrub. Antes havia dois
    // denominadores em desacordo (innerHeight*8 no JS vs 800vh no CSS), o que
    // fazia a estatua saltar quando a barra de URL do iOS aparecia/sumia.
    if (dom.cinematicTrack) {
        metrics.trackTop = dom.cinematicTrack.getBoundingClientRect().top + liveScroll;
        metrics.trackLength = Math.max(1, dom.cinematicTrack.offsetHeight - window.innerHeight);
    }

    if (dom.professionalSections) {
        metrics.professionalTop = dom.professionalSections.getBoundingClientRect().top + liveScroll;
    }

    if (dom.closingStage) {
        metrics.closingTop = dom.closingStage.getBoundingClientRect().top + liveScroll;
        metrics.closingHeight = dom.closingStage.offsetHeight;
    }

    if (dom.slide2Image) {
        const rect = dom.slide2Image.getBoundingClientRect();
        metrics.harveyImage = {
            left: rect.left,
            top: rect.top + liveScroll,
            right: rect.right,
            bottom: rect.bottom + liveScroll
        };
    }
}

function updateScrollMetrics() {
    scrollTop = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
}

function getPixelRatio() {
    const maxRatio = usesFragmentSculpture() ? 1 : (window.innerWidth < 760 ? 1.5 : 2);
    return Math.min(window.devicePixelRatio || 1, maxRatio);
}

function showWebGLFallback() {
    document.body.classList.remove('webgl-loading');
    document.body.classList.add('webgl-unavailable');
    if (usesFragmentSculpture()) {
        introSequenceReady = true;
        document.body.classList.add(`route-${isRouteFour() ? '4' : '3'}-intro-ready`);
    }
    updateScrollMetrics();
    document.getElementById('slide-1')?.classList.add('active');
    if (canvas) {
        canvas.setAttribute('aria-hidden', 'true');
    }
}

// A primeira cena só começa quando o GLB já foi preparado. Assim, o texto,
// os cacos e os backgrounds entram no mesmo instante, em vez de cada camada
// iniciar com o próprio atraso de carregamento/renderização.
function releaseIntroSequence() {
    if (!usesFragmentSculpture() || introSequenceReady) return;

    introSequenceReady = true;
    document.body.classList.add(`route-${isRouteFour() ? '4' : '3'}-intro-ready`);
    introPendingSlideStates.forEach((active, index) => {
        dom.slides[index]?.classList.toggle('active', active);
    });
    if (dom.slide2Image) {
        dom.slide2Image.classList.toggle('active', introPendingSlide2ImageActive);
    }
}

// --- Интерактивное вращение модели от курсора ---
let mouseX = 0;
let mouseY = 0;
let targetMouseX = 0;
let targetMouseY = 0;

// --- Кастомный двойной курсор ---
let cursorX = window.innerWidth / 2;
let cursorY = window.innerHeight / 2;
let outerCursorX = window.innerWidth / 2;
let outerCursorY = window.innerHeight / 2;

// --- Фоновый шейдер с бронзовыми жидкими блобами ---
let bgMaterial;
let glassBackgroundTarget;
const glassBackgroundResolution = new THREE.Vector2(1, 1);
const shaderUniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uScroll: { value: 0 },
    uHologramMix: warmModelUniform
};

// --- Система летающих золотых искр (Forge Sparks) ---
let sparkParticles; // Группа частиц-искр
const sparkCount = usesFragmentSculpture() ? (isRouteFour() ? 260 : 180) : 450; // Menos partículas nas rotas com cacos para preservar fluidez.
const sparkData = []; // Физические свойства частиц (скорость, фаза покачивания)

// Размеры экрана
const sizes = {
    width: window.innerWidth,
    height: window.innerHeight
};

// --- Подготовка текстовых заголовков для побуквенной анимации ---
function splitTitlesIntoChars() {
    const titles = document.querySelectorAll('.slide-title');
    titles.forEach(title => {
        const text = title.innerHTML;
        let newHTML = '';
        let delayCounter = 0;
        
        // Разделяем строку по тегу <br> (игнорируя регистр)
        const parts = text.split(/(<br\s*\/?>)/i);
        
        parts.forEach(part => {
            if (part.toLowerCase().startsWith('<br')) {
                newHTML += part;
            } else {
                for (let i = 0; i < part.length; i++) {
                    if (part[i] === ' ') {
                        newHTML += ' '; // Пробел оставляем без span
                    } else {
                        // Каждая буква получает задержку для эффекта 'волны'
                        newHTML += `<span class="char" style="transition-delay: ${delayCounter * 0.035}s">${part[i]}</span>`;
                        delayCounter++;
                    }
                }
            }
        });
        
        title.innerHTML = newHTML;
    });
}

// --- Инициализация WebGL Сцены ---
function init() {
    // Подготавливаем текст и fallback независимо от наличия WebGL.
    splitTitlesIntoChars();

    if (!canvas) {
        showWebGLFallback();
        return;
    }

    dom.cursorInner = document.querySelector('.cursor-inner');
    dom.cursorOuter = document.querySelector('.cursor-outer');
    dom.slides = [1, 2, 3, 4].map((index) => document.getElementById(`slide-${index}`));
    dom.slide2Image = document.getElementById('slide-2-img');
    dom.cinematicTrack = document.querySelector('[data-cinematic-track]');
    dom.professionalSections = document.querySelector('[data-professional-sections]');
    dom.closingStage = document.querySelector('[data-closing-stage]');
    dom.closingSlogan = document.querySelector('.closing-slogan');
    dom.fills = [1, 2, 3, 4].map((index) => document.getElementById(`dash-fill-${index}`));
    dom.gridDots = Array.from(document.querySelectorAll('.grid-dot'));
    setupWarmImageHover();
    updateScrollMetrics();
    measureLayout();
    window.addEventListener('load', measureLayout);

    // Fontes, imagens e o carrossel mudam a altura do documento depois do
    // DOMContentLoaded; remedimos por evento, nunca por frame.
    if (typeof ResizeObserver !== 'undefined') {
        const layoutObserver = new ResizeObserver(measureLayout);
        if (dom.cinematicTrack) layoutObserver.observe(dom.cinematicTrack);
        if (dom.professionalSections) layoutObserver.observe(dom.professionalSections);
        if (dom.closingStage) layoutObserver.observe(dom.closingStage);
        layoutObserver.observe(document.documentElement);
    }

    // 1. Создание сцены с глубоким фоном текущей вариации
    scene = new THREE.Scene();
    const sceneColor = isRouteTwo() ? '#18050b' : (isRouteFour() ? '#050505' : '#07111f');
    // V3 e V4 usam o canvas como camada de atmosfera + escultura. O fundo
    // deve ser desenhado pelo plano shader atrás do modelo, sem um clear/fog
    // opaco que possa achatar ou apagar o bronze.
    scene.background = (isRouteThree() || isRouteFour() || isRouteSeven()) ? null : new THREE.Color(sceneColor);
    scene.fog = (isRouteThree() || isRouteFour() || isRouteSeven()) ? null : new THREE.FogExp2(sceneColor, 0.01);

    // 2. Камера
    camera = new THREE.PerspectiveCamera(50, sizes.width / sizes.height, 0.1, 100);
    // A camada 1 fica reservada ao preenchimento dedicado da estátua; a
    // câmera continua enxergando as camadas normal (0) e do modelo (1).
    camera.layers.enable(1);
    camera.position.set(0, 0.2, 3.0); // Красивое среднее стартовое расстояние для лошади
    scene.add(camera);

    // Добавляем премиальный интерактивный фоновый шейдер с бронзовыми блобами
    if (!isRouteThree() || isRouteFive() || isRouteSix() || isRouteSeven()) createBackgroundShader();

    // 3. Рендерер с поддержкой высококачественных теней и цветокоррекции
    try {
        renderer = new THREE.WebGLRenderer({
            canvas: canvas,
            antialias: !usesFragmentSculpture(),
            alpha: usesFragmentSculpture(),
            powerPreference: "high-performance"
        });
    } catch (error) {
        console.warn('WebGL indisponível; mantendo a experiência em modo estático.', error);
        showWebGLFallback();
        return;
    }

    document.body.classList.remove('webgl-loading');
    document.body.classList.add('webgl-ready');
    renderer.setSize(sizes.width, sizes.height);
    renderer.setPixelRatio(getPixelRatio());
    if (isRouteSeven() && 'transmissionResolutionScale' in renderer) {
        renderer.transmissionResolutionScale = 1.0;
    }
    if (isRouteSeven()) {
        const pixelRatio = renderer.getPixelRatio();
        glassBackgroundTarget = new THREE.WebGLRenderTarget(
            Math.floor(sizes.width * pixelRatio),
            Math.floor(sizes.height * pixelRatio),
            { depthBuffer: false, stencilBuffer: false }
        );
        glassBackgroundTarget.texture.name = 'v7-glass-background';
        glassBackgroundResolution.set(glassBackgroundTarget.width, glassBackgroundTarget.height);
    }
    
    // Включаем мягкие тени и кинематографичную цветопередачу с повышенной яркостью экспозиции
    renderer.shadowMap.enabled = !usesFragmentSculpture();
    renderer.shadowMap.type = THREE.BasicShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isRouteSeven() ? 0.9 : (isRouteThree() ? neutralExposure : (isRouteFour() ? 1.65 : 2.2));

    // As rotas com cacos usam metalness real (bronze no hover na V3 e bronze
    // permanente na V4); sem um envMap o PBR nao tem
    // o que refletir e o metal fica opaco/morto. Um PMREM gerado a partir de
    // um "quarto" neutro da a especularidade que a cena dramatica (poucas
    // luzes, sem ambiente) nao fornece sozinha.
    if (usesFragmentSculpture()) {
        const pmremGenerator = new THREE.PMREMGenerator(renderer);
        scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.035).texture;
        if ('environmentIntensity' in scene) scene.environmentIntensity = 0.55;
        pmremGenerator.dispose();
    }

    // 4. Создание контрастного драматичного освещения (Chiaroscuro)
    createDramaticLighting();

    // 5. Создание летающих золотых искр (Forge Sparks)
    createSparks();

    // 6. Загрузка 3D модели бронзовой лошади
    loadModel();

    // --- Обработчики событий ---
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('scroll', () => {
        scrollTop = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    }, { passive: true });

    window.addEventListener('pointermove', (event) => {
        if (!hasPrecisePointer) return;

        // Мгновенное обновление координат для внутреннего курсора
        cursorX = event.clientX;
        cursorY = event.clientY;
        if (dom.cursorInner) {
            dom.cursorInner.style.left = `${cursorX}px`;
            dom.cursorInner.style.top = `${cursorY}px`;
        }
        document.body.classList.add('has-custom-cursor', 'cursor-ready');

        // Нормализуем координаты курсора от -1 до 1 для вращения модели и шейдера
        targetMouseX = (event.clientX / window.innerWidth) * 2 - 1;
        targetMouseY = (event.clientY / window.innerHeight) * 2 - 1;
        updateModelHover(event);
    });
    window.addEventListener('pointerleave', () => {
        if (!isRouteThree()) return;
        setWarmImageHover(false);
        modelHoverTarget = 0;
        modelHoverPending = false;
    });

    const updateReducedMotion = (event) => {
        prefersReducedMotion = event.matches;
        if (prefersReducedMotion) {
            targetMouseX = 0;
            targetMouseY = 0;
        }
    };
    if (reducedMotionQuery.addEventListener) {
        reducedMotionQuery.addEventListener('change', updateReducedMotion);
    } else {
        reducedMotionQuery.addListener(updateReducedMotion);
    }

    setupBeatObserver();
    setupRenderGate();

    // Запуск цикла анимации
    animate();

}

// --- Настройка высококонтрастного сценического освещения ---
function createDramaticLighting() {
    const legalAccent = isRouteSeven() ? '#baf4ff' : (isRouteFour() ? '#c47a43' : (isRouteThree() ? '#ffffff' : (isRouteTwo() ? '#f1b85b' : '#e7d2a4')));
    const legalRim = isRouteSeven() ? '#42c7ee' : (isRouteFour() ? '#6f4a35' : (isRouteThree() ? '#ffffff' : (isRouteTwo() ? '#ef5961' : '#99b6db')));
    const legalFill = isRouteSeven() ? '#74dff6' : (isRouteFour() ? '#ead7c4' : (isRouteThree() ? '#ffffff' : (isRouteTwo() ? '#ffe0cc' : '#f4e6c8')));
    const ambientColor = isRouteSeven() ? '#c9f5ff' : (isRouteFour() ? '#c9c9c9' : (isRouteThree() ? '#ffffff' : '#f3eadf'));

    // A V3 usa energia mais baixa para preservar os meios-tons do mármore;
    // a V4 recupera energia para o bronze oxidado ganhar massa.
    const ambientLight = new THREE.AmbientLight(ambientColor, usesFragmentSculpture() ? (isRouteFour() ? 0.11 : 0.07) : 0.1);
    lightingRig.ambient = ambientLight;
    scene.add(ambientLight);

    // 1. Luz principal controlada para desenhar as dobras sem estourar o branco.
    const keyLight = new THREE.SpotLight(legalAccent, isRouteSeven() ? 1.8 : (isRouteFour() ? 12 : (isRouteThree() ? 4.6 : 18.0)));
    lightingRig.key = keyLight;
    keyLight.position.set(4, 6, 3);
    keyLight.angle = Math.PI / 4;
    keyLight.penumbra = 0.9;
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 15;
    keyLight.shadow.bias = -0.001;
    scene.add(keyLight);

    // 2. Contorno mais discreto para preservar a leitura das sombras.
    const rimLight = new THREE.DirectionalLight(legalRim, isRouteSeven() ? 1.15 : (isRouteFour() ? 5.2 : (isRouteThree() ? 2.3 : 10.0)));
    lightingRig.rim = rimLight;
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    // 3. Preenchimento baixo, apenas para não perder completamente os detalhes.
    const fillLight = new THREE.DirectionalLight(legalFill, isRouteSeven() ? 0.18 : (isRouteFour() ? 1.15 : (isRouteThree() ? 0.6 : 0.8)));
    lightingRig.fill = fillLight;
    fillLight.position.set(-2, -4, 2);
    scene.add(fillLight);

    if (usesFragmentSculpture()) {
        const modelFill = new THREE.DirectionalLight(isRouteSeven() ? '#6dd9ed' : (isRouteFour() ? '#d6a77d' : '#fff0dc'), isRouteSeven() ? 0.25 : (isRouteFour() ? 1.25 : 0.8));
        modelFill.position.set(-2.5, 2.5, 4.5);
        modelFill.layers.set(1);
        lightingRig.modelFill = modelFill;
        scene.add(modelFill);
    }
}

// --- Estado cromático temporário da segunda dobra da V3 ---
function setWarmImageHover(isWarm) {
    if (warmImageHoverActive === isWarm) return;
    warmImageHoverActive = isWarm;
    warmHoverTarget = isWarm ? 1 : 0;
    document.body.classList.toggle('route-3-warm', isWarm);
}

function isPointerOverHarvey(event) {
    if (!dom.slide2Image?.classList.contains('active')) return false;

    const rect = metrics.harveyImage;
    const pointerDocumentY = event.clientY + scrollTop;
    return event.clientX >= rect.left
        && event.clientX <= rect.right
        && pointerDocumentY >= rect.top
        && pointerDocumentY <= rect.bottom;
}

function setupWarmImageHover() {
    if (!isRouteThree() || !dom.slide2Image) return;
    if (isRouteFive() || isRouteSix() || isRouteSeven()) {
        dom.slide2Image.addEventListener('focus', () => {
            if (dom.slide2Image.classList.contains('active')) setWarmImageHover(true);
        });
        dom.slide2Image.addEventListener('blur', () => setWarmImageHover(false));
        window.addEventListener('blur', () => setWarmImageHover(false));
    }
    if (!hasPrecisePointer) return;

    // Mantém o caminho original quando a imagem recebe eventos diretamente.
    // O listener global abaixo cobre também o período em que a máscara visual
    // está sobreposta pelo canvas e evita que o hover dependa de pointer-events.
    dom.slide2Image.addEventListener('pointerenter', () => setWarmImageHover(true));
    dom.slide2Image.addEventListener('pointerleave', () => setWarmImageHover((isRouteFive() || isRouteSix() || isRouteSeven()) && dom.slide2Image.matches(':focus-visible')));
}

// O hover local da estátua é independente do hover global do Harvey.
function updateModelHover(event) {
    if (!isRouteThree()) return;
    if (isRouteFive() || isRouteSix() || isRouteSeven()) {
        setWarmImageHover(isPointerOverHarvey(event) || (dom.slide2Image.matches(':focus-visible') && dom.slide2Image.classList.contains('active')));
        return;
    }

    const eventTarget = event.target instanceof Element ? event.target : null;
    const overHarvey = isPointerOverHarvey(event);
    const isInteractiveOverlay = eventTarget?.closest('a, button')
        || dom.slide2Image?.contains(eventTarget)
        || overHarvey;

    setWarmImageHover(overHarvey);

    if (!hasPrecisePointer || !camera || !gltfModel || isInteractiveOverlay) {
        modelHoverTarget = 0;
        modelHoverPending = false;
        return;
    }

    modelPointer.set(
        (event.clientX / window.innerWidth) * 2 - 1,
        -((event.clientY / window.innerHeight) * 2 - 1)
    );
    modelHoverPending = true;
}

function processModelHover(deltaTime) {
    modelHoverCooldown -= deltaTime;
    if (!modelHoverPending || modelHoverCooldown > 0 || !camera || !gltfModel || !modelPivot) return;

    modelHoverCooldown = 1 / 30;
    modelHoverPending = false;
    modelRaycaster.setFromCamera(modelPointer, camera);
    modelPivot.getWorldPosition(modelHoverSphere.center);
    modelHoverSphere.radius = modelHoverSphereRadius * modelPivot.scale.x;
    const hit = modelRaycaster.ray.distanceToPoint(modelHoverSphere.center) <= modelHoverSphere.radius;
    modelHoverTarget = hit ? 1 : 0;
    if (hit) modelRaycaster.ray.closestPointToPoint(modelHoverSphere.center, modelHoverPointTarget);
}

function updateWarmScene(deltaTime) {
    if (!isRouteThree()) return;

    const smoothing = prefersReducedMotion ? 1 : 1 - Math.exp(-deltaTime * 4.5);
    warmHoverValue += (warmHoverTarget - warmHoverValue) * smoothing;
    const modelSmoothing = prefersReducedMotion ? 1 : 1 - Math.exp(-deltaTime * 9);
    modelHoverValue += (modelHoverTarget - modelHoverValue) * modelSmoothing;
    modelHoverPoint.lerp(modelHoverPointTarget, modelSmoothing);

    const warm = warmHoverValue;
    const hoverAmbientColor = isRouteSeven() ? glassAmbientColor : (isRouteSix() ? crystalAmbientColor : warmAmbientColor);
    const hoverKeyColor = isRouteSeven() ? glassKeyColor : (isRouteSix() ? crystalKeyColor : warmKeyColor);
    const hoverRimColor = isRouteSeven() ? glassRimColor : (isRouteSix() ? crystalRimColor : warmRimColor);
    const hoverFillColor = isRouteSeven() ? glassFillColor : (isRouteSix() ? crystalFillColor : warmFillColor);
    const hoverSparkColor = isRouteSeven() ? glassSparkColor : (isRouteSix() ? crystalSparkColor : warmSparkColor);
    if (lightingRig.ambient) {
        lightingRig.ambient.color.lerpColors(neutralLightColor, hoverAmbientColor, warm);
        lightingRig.ambient.intensity = THREE.MathUtils.lerp(0.07, 0.16, warm);
    }
    if (lightingRig.key) {
        lightingRig.key.color.lerpColors(neutralLightColor, hoverKeyColor, warm);
        lightingRig.key.intensity = THREE.MathUtils.lerp(4.6, 7.2, warm);
    }
    if (lightingRig.rim) {
        lightingRig.rim.color.lerpColors(neutralLightColor, hoverRimColor, warm);
        lightingRig.rim.intensity = THREE.MathUtils.lerp(2.3, 3.8, warm);
    }
    if (lightingRig.fill) {
        lightingRig.fill.color.lerpColors(neutralLightColor, hoverFillColor, warm);
        lightingRig.fill.intensity = THREE.MathUtils.lerp(0.6, 1.0, warm);
    }
    if (lightingRig.modelFill) {
        lightingRig.modelFill.color.lerpColors(neutralLightColor, hoverKeyColor, warm);
        lightingRig.modelFill.intensity = THREE.MathUtils.lerp(0.8, 1.8, warm);
    }

    if (sparkParticles?.material) {
        sparkParticles.material.color.lerpColors(neutralSparkColor, hoverSparkColor, warm);
    }

    if (renderer) {
        renderer.toneMappingExposure = THREE.MathUtils.lerp(neutralExposure, isRouteSeven() ? 1.02 : 1.22, warm);
    }

    modelHoverUniform.value = modelHoverValue;
    warmModelUniform.value = warmHoverValue;
    if (isRouteFive() || isRouteSix() || isRouteSeven()) {
        // Keep solid marble depth at rest; the hologram exposes rear surfaces
        // and the background through the actual mesh, not a CSS canvas filter.
        hologramMaterials.forEach((material) => {
            material.depthWrite = isRouteSeven() ? true : warmHoverValue < 0.01;
        });
    }
}

function addBronzePatinaShader(material) {
    if (!usesFragmentSculpture() || !material.isMaterial) return;
    if (isRouteFive() || isRouteSix() || isRouteSeven()) {
        material.transparent = !isRouteSeven();
        material.side = THREE.DoubleSide;
        material.forceSinglePass = !isRouteSeven();
        hologramMaterials.add(material);
    }

    material.onBeforeCompile = (shader) => {
        shader.uniforms.uBronzeMix = modelHoverUniform;
        shader.uniforms.uWarmMix = warmModelUniform;
        shader.uniforms.uStaticBronze = { value: isRouteFour() ? 1 : 0 };
        shader.uniforms.uBronzeColor = { value: bronzeModelColor };
        shader.uniforms.uPatinaColor = { value: bronzePatinaColor };
        shader.uniforms.uHighlightColor = { value: bronzeHighlightColor };
        shader.uniforms.uBronzeHoverPoint = { value: modelHoverPoint };
        shader.uniforms.uBronzeHoverRadius = { value: 0.68 };
        shader.uniforms.uBronzeHoverFeather = { value: 0.34 };
        shader.uniforms.uBronzeRoughness = { value: bronzeModelRoughness };
        shader.uniforms.uBronzeMetalness = { value: bronzeModelMetalness };
        // Reaproveita o mesmo relogio do shader de fundo: nao precisa de um
        // uniform proprio nem de outro update() no loop de animacao.
        shader.uniforms.uModelTime = shaderUniforms.uTime;
        if (isRouteSeven() && glassBackgroundTarget) {
            shader.uniforms.uGlassBackground = { value: glassBackgroundTarget.texture };
            shader.uniforms.uGlassResolution = {
                value: glassBackgroundResolution
            };
        }

        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying vec3 vBronzeWorldPosition;'
            )
            .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvBronzeWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;'
            );

        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
uniform float uBronzeMix;
uniform float uWarmMix;
uniform float uStaticBronze;
uniform vec3 uBronzeColor;
uniform vec3 uPatinaColor;
uniform vec3 uHighlightColor;
uniform vec3 uBronzeHoverPoint;
uniform float uBronzeHoverRadius;
uniform float uBronzeHoverFeather;
uniform float uBronzeRoughness;
uniform float uBronzeMetalness;
uniform float uModelTime;
varying vec3 vBronzeWorldPosition;

// Ruido de valor 3D barato, so para quebrar a perfeicao geometrica da
// esfera de hover e da textura de pátina — sem isso o metal "acende" como
// um preenchimento de cor liso, o que lê como efeito de template generico.
float bronzeHash(float n) { return fract(sin(n) * 43758.5453123); }
float bronzeNoise(vec3 x) {
    vec3 p = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n = p.x + p.y * 57.0 + 113.0 * p.z;
    return mix(mix(mix(bronzeHash(n), bronzeHash(n + 1.0), f.x),
                   mix(bronzeHash(n + 57.0), bronzeHash(n + 58.0), f.x), f.y),
               mix(mix(bronzeHash(n + 113.0), bronzeHash(n + 114.0), f.x),
                   mix(bronzeHash(n + 170.0), bronzeHash(n + 171.0), f.x), f.y), f.z);
}
${isRouteSeven() ? `
uniform sampler2D uGlassBackground;
uniform vec2 uGlassResolution;
` : ''}

float bronzeMixAmount = 0.0;
float bronzeFresnelGlow = 0.0;

float bronzeHoverMask() {
    float edgeWobble = (bronzeNoise(vBronzeWorldPosition * 2.6 + uModelTime * 0.12) - 0.5) * 0.22;
    float distanceFromCursor = distance(vBronzeWorldPosition, uBronzeHoverPoint);
    float edge = max(0.001, uBronzeHoverRadius + edgeWobble);
    float innerEdge = max(0.0005, edge - uBronzeHoverFeather);
    return 1.0 - smoothstep(innerEdge, edge, distanceFromCursor);
}`
            )
            .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
float bronzeMask = bronzeHoverMask();
bronzeMixAmount = ${isRouteSeven() ? '0.0' : 'clamp(max(uStaticBronze, max(uWarmMix, uBronzeMix * bronzeMask) * 0.92), 0.0, 1.0)'};

// Textura de pátina: manchas organicas de oxidação em vez da faixa
// senoidal perfeita anterior, para o bronze parecer trabalhado a mão.
float patinaCells = bronzeNoise(vBronzeWorldPosition * 6.0) * 0.6
    + bronzeNoise(vBronzeWorldPosition * 14.0 + 11.3) * 0.4;
vec3 bronzeBase = mix(uBronzeColor, uPatinaColor, smoothstep(0.5, 0.82, patinaCells) * 0.4);
diffuseColor.rgb = mix(diffuseColor.rgb, bronzeBase, bronzeMixAmount);

// Frente de fusão: um anel mais quente e claro acompanha a borda do avanço
// do metal, como bronze recém-forjado ainda incandescente na periferia.
float meltFront = 4.0 * bronzeMask * (1.0 - bronzeMask);
diffuseColor.rgb += uHighlightColor * meltFront * uBronzeMix * 0.5;`
            )
            .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, uBronzeRoughness, bronzeMixAmount);`
            )
            .replace(
                '#include <metalnessmap_fragment>',
                `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, uBronzeMetalness, bronzeMixAmount);`
            )
            .replace(
                '#include <normal_fragment_maps>',
                `#include <normal_fragment_maps>
// Fresnel em espaço de vista: acende a borda do bronze contra a luz,
// dando volume metálico real em vez de um preenchimento plano de cor.
float bronzeFresnel = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
bronzeFresnelGlow = bronzeFresnel * bronzeMixAmount;`
            )
            .replace(
                '#include <opaque_fragment>',
                `// Brilho ambiente do material sob luz direta.
outgoingLight += ${(isRouteSix() || isRouteSeven()) ? 'vec3(0.02, 0.12, 0.18)' : 'vec3(0.14, 0.06, 0.02)'} * bronzeMixAmount;
// Reflexo de borda (fresnel) + um leve véu que percorre a superfície ao
// longo do tempo, como luz deslizando sobre metal escovado — a assinatura
// que faz o hover parecer uma peça viva, não um filtro de cor estático.
float bronzeSheenSweep = 0.5 + 0.5 * sin(vBronzeWorldPosition.y * 5.0 - uModelTime * 1.1);
outgoingLight += uHighlightColor * bronzeFresnelGlow * (0.55 + bronzeSheenSweep * 0.45);
${isRouteSeven() ? `
// Liquid glass: transmission, chromatic dispersion and fluid caustics.
float glassFresnel = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.1);
float glassLargeFlow = bronzeNoise(vBronzeWorldPosition * 2.15);
float glassMediumFlow = bronzeNoise(vBronzeWorldPosition * 6.4 + vec3(3.2, 7.1, 4.6));
float glassMicroFlow = bronzeNoise(vBronzeWorldPosition * 16.0 + vec3(9.0, 1.8, 5.4));

// Camadas de movimento quebram a superfície sem transformá-la em uma
// textura opaca: o vidro continua revelando a luz através do corpo.
float fluidBandA = 0.5 + 0.5 * sin(vBronzeWorldPosition.x * 4.2 + vBronzeWorldPosition.z * 5.1 + glassLargeFlow * 5.0 - uModelTime * 0.045);
float fluidBandB = 0.5 + 0.5 * sin(vBronzeWorldPosition.y * 7.0 - vBronzeWorldPosition.x * 3.4 + glassMediumFlow * 6.0 + uModelTime * 0.03);
float fluidCaustic = pow(clamp(fluidBandA * 0.58 + fluidBandB * 0.42, 0.0, 1.0), 3.8);
float glassFacet = glassLargeFlow * 0.46 + glassMediumFlow * 0.36 + glassMicroFlow * 0.18;

// Pequena separação RGB na refração: azul fica mais aberto nas bordas,
// enquanto verde/ciano preservam o corpo translúcido no centro.
float dispersion = clamp(glassFresnel * (0.7 + glassMicroFlow * 0.3), 0.0, 1.0);
vec3 glassBody = mix(vec3(0.012, 0.075, 0.12), vec3(0.08, 0.31, 0.43), glassFacet);
glassBody += vec3(0.025, 0.22, 0.34) * fluidCaustic;
glassBody += vec3(0.02, 0.22, 0.38) * glassFresnel;
glassBody += vec3(0.04, 0.17, 0.26) * dispersion;
glassBody.b += dispersion * 0.28;

// Refração screen-space: o fundo foi renderizado antes do modelo em uma
// textura limpa. A normal desloca a amostra, e cada canal recebe uma distância
// diferente para criar aberração cromática real, não um contorno desenhado.
vec2 glassUv = gl_FragCoord.xy / uGlassResolution;
vec2 glassBend = normalize(normal.xy + vec2(0.0001)) * (0.006 + glassFresnel * 0.018);
glassBend += vec2(sin(vBronzeWorldPosition.y * 4.0), cos(vBronzeWorldPosition.x * 3.0)) * 0.0025;
float glassChroma = 0.002 + glassFresnel * 0.010;
vec2 glassUvR = clamp(glassUv + glassBend * 1.55 + vec2(glassChroma, 0.0), 0.001, 0.999);
vec2 glassUvG = clamp(glassUv + glassBend * 0.95, 0.001, 0.999);
vec2 glassUvB = clamp(glassUv + glassBend * 0.55 - vec2(glassChroma, 0.0), 0.001, 0.999);
vec3 refractedScene = vec3(
    texture2D(uGlassBackground, glassUvR).r,
    texture2D(uGlassBackground, glassUvG).g,
    texture2D(uGlassBackground, glassUvB).b
);
glassBody = mix(glassBody, glassBody * 0.32 + refractedScene * 0.84, 0.48 + glassFresnel * 0.28);

// Pontos de luz finos funcionam como reflexos internos atravessando o líquido.
float glassGlint = pow(max(0.0, sin(vBronzeWorldPosition.y * 18.0 + vBronzeWorldPosition.x * 9.0)), 34.0);
glassBody += vec3(0.46, 0.86, 1.0) * glassGlint * (0.12 + glassFresnel * 0.2);
// Preserva a contribuição de transmissão/refração calculada pelo
// MeshPhysicalMaterial e soma apenas a assinatura líquida da superfície.
outgoingLight = outgoingLight * (0.62 + glassFresnel * 0.22)
    + glassBody * (0.22 + glassFresnel * 0.26);
diffuseColor.a = 1.0;
` : isRouteSix() ? `
// Mineral crystal: layered facets, internal fractures and cool refracted light.
float crystalFresnel = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.4);
float crystalLargeFacet = bronzeNoise(vBronzeWorldPosition * 3.2 + vec3(uModelTime * 0.025));
float crystalMediumFacet = bronzeNoise(vBronzeWorldPosition * 8.5 + vec3(4.7, 2.1, 6.3));
float crystalMicroFacet = bronzeNoise(vBronzeWorldPosition * 19.0 + vec3(8.2, 3.4, 1.7));
float crystalFacet = crystalLargeFacet * 0.42 + crystalMediumFacet * 0.38 + crystalMicroFacet * 0.20;
float crystalVein = smoothstep(0.54, 0.78, crystalFacet);

// Linhas quebradas finas simulam inclusões e planos internos, sem virar uma
// grade regular. O ruído desloca cada fratura e o fwidth evita serrilhado.
float fractureNoise = bronzeNoise(vBronzeWorldPosition * 5.5 + vec3(7.0));
float fractureA = abs(sin(vBronzeWorldPosition.x * 12.0 + vBronzeWorldPosition.y * 7.0 + fractureNoise * 5.0));
float fractureB = abs(sin(vBronzeWorldPosition.z * 15.0 - vBronzeWorldPosition.y * 5.0 + fractureNoise * 7.0));
float fractureWidth = max(fwidth(fractureA), 0.018);
float fractureLines = max(1.0 - smoothstep(fractureWidth, fractureWidth * 3.2, fractureA),
                          1.0 - smoothstep(fractureWidth, fractureWidth * 3.2, fractureB));
fractureLines *= smoothstep(0.48, 0.82, crystalMediumFacet);

float crystalSpark = pow(max(0.0, sin(vBronzeWorldPosition.y * 17.0 + vBronzeWorldPosition.x * 8.0 - uModelTime * 0.7)), 18.0);
vec3 crystalColor = mix(vec3(0.025, 0.13, 0.20), vec3(0.12, 0.40, 0.54), crystalLargeFacet);
crystalColor = mix(crystalColor, vec3(0.58, 0.88, 0.98), crystalVein * 0.82);
crystalColor += vec3(0.18, 0.62, 0.84) * crystalFresnel;
crystalColor += vec3(0.38, 0.82, 1.0) * fractureLines * 0.62;
crystalColor += vec3(0.76, 0.97, 1.0) * crystalSpark * 0.34;
outgoingLight = mix(outgoingLight, crystalColor * (0.82 + crystalFresnel * 2.15), 0.9);
diffuseColor.a *= clamp(0.34 + crystalFresnel * 0.52 + crystalVein * 0.16 + fractureLines * 0.08, 0.0, 0.94);
` : isRouteFive() ? `
// Open holographic shell: contour light and a fine, antialiased scan lattice.
float holoRim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0);
vec2 holoCoords = vec2(vBronzeWorldPosition.y * 60.0 - uModelTime * 0.35,
                      (vBronzeWorldPosition.x + vBronzeWorldPosition.z * 0.45) * 42.0);
vec2 holoDistance = abs(fract(holoCoords - 0.5) - 0.5);
vec2 holoAA = max(fwidth(holoCoords), vec2(0.015));
vec2 holoLines = 1.0 - smoothstep(vec2(0.025), vec2(0.025) + holoAA * 0.7, holoDistance);
float holoGrid = max(holoLines.x, holoLines.y * 0.48);
float holoPulse = 0.5 + 0.5 * sin(vBronzeWorldPosition.y * 9.0 - uModelTime * 1.8);
float holoAlpha = clamp(0.025 + holoGrid * 0.62 + holoRim * 0.6, 0.0, 0.88);
vec3 holoLight = mix(vec3(0.32, 0.07, 0.012), vec3(0.95, 0.32, 0.07), holoGrid);
holoLight += vec3(0.65, 0.2, 0.04) * holoRim * (0.75 + holoPulse * 0.25);
outgoingLight = mix(outgoingLight, holoLight, uWarmMix);
diffuseColor.a *= mix(1.0, holoAlpha, uWarmMix);
if (uWarmMix > 0.98 && holoAlpha < 0.06) discard;
` : ''}
#include <opaque_fragment>`
            );
    };

    material.customProgramCacheKey = () => isRouteSeven() ? 'v7-liquid-glass' : (isRouteSix() ? 'v6-crystal' : (isRouteFive() ? 'v5-bronze-hologram' : 'fragment-bronze-patina'));
    material.needsUpdate = true;
}

// --- Создание системы кинематографических золотых искр (Forge Sparks) ---
function createSparkTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
    const sparkCore = isRouteFour() ? 'rgba(232, 170, 112, 1)' : (isRouteThree() ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 246, 218, 1)');
    const sparkGlow = isRouteFour() ? 'rgba(194, 116, 61, 0.78)' : (isRouteThree() ? 'rgba(255, 255, 255, 0.72)' : 'rgba(231, 210, 164, 0.85)');
    const sparkFade = isRouteFour() ? 'rgba(138, 78, 42, 0.24)' : (isRouteThree() ? 'rgba(255, 255, 255, 0.22)' : 'rgba(231, 210, 164, 0.3)');
    gradient.addColorStop(0, sparkCore);
    gradient.addColorStop(0.25, sparkGlow);
    gradient.addColorStop(0.6, sparkFade);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)'); // Прозрачный край
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 16, 16);
    return new THREE.CanvasTexture(canvas);
}

function createSparks() {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(sparkCount * 3);
    const colors = new Float32Array(sparkCount * 3);

    for (let i = 0; i < sparkCount; i++) {
        // Случайное распределение в облаке вокруг модели лошади
        const x = (Math.random() - 0.5) * 6.5;
        const y = (Math.random() - 0.5) * 5.0 - 0.5; // Распределяем по высоте
        const z = (Math.random() - 0.5) * 6.5;

        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;

        // A V3 mantém as partículas monocromáticas; a V4 troca o branco por
        // pequenos acentos de bronze para manter o fundo em preto e branco.
        if (isRouteFour()) {
            colors[i * 3] = 0.82 + Math.random() * 0.18;
            colors[i * 3 + 1] = 0.36 + Math.random() * 0.24;
            colors[i * 3 + 2] = 0.12 + Math.random() * 0.12;
        } else if (isRouteThree()) {
            const grayscale = 0.72 + Math.random() * 0.28;
            colors[i * 3] = grayscale;
            colors[i * 3 + 1] = grayscale;
            colors[i * 3 + 2] = grayscale;
        } else if (isRouteTwo()) {
            if (Math.random() < 0.7) {
                colors[i * 3] = 1.0;
                colors[i * 3 + 1] = 0.16 + Math.random() * 0.18;
                colors[i * 3 + 2] = 0.14 + Math.random() * 0.12;
            } else {
                colors[i * 3] = 1.0;
                colors[i * 3 + 1] = 0.74 + Math.random() * 0.14;
                colors[i * 3 + 2] = 0.6 + Math.random() * 0.16;
            }
        } else if (Math.random() < 0.6) {
            // Роскошный насыщенный огненно-оранжевый
            colors[i * 3] = 1.0;                  // R
            colors[i * 3 + 1] = 0.4 + Math.random() * 0.15; // G (смещение к насыщенному оранжевому)
            colors[i * 3 + 2] = 0.05 + Math.random() * 0.1;  // B (убираем лишний синий для глубины цвета)
        } else {
            // Элегантный космический светло-голубой (в цвет контурного освещения)
            colors[i * 3] = 0.55 + Math.random() * 0.15; // R
            colors[i * 3 + 1] = 0.82 + Math.random() * 0.12; // G
            colors[i * 3 + 2] = 1.0;                    // B
        }

        // Сохраняем индивидуальные физические параметры частицы
        sparkData.push({
            speedX: (Math.random() - 0.5) * 0.4, // Дрейф влево-вправо (в стороны)
            speedY: 0.15 + Math.random() * 0.3,  // Скорость подъема вверх
            speedZ: (Math.random() - 0.5) * 0.4, // Дрейф вперед-назад (в стороны)
            swaySpeed: 0.5 + Math.random() * 1.5, // Скорость покачивания из стороны в сторону
            swayRadius: 0.05 + Math.random() * 0.15, // /Радиус покачивания
            phase: Math.random() * Math.PI * 2 // Начальная фаза для плавности
        });
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
        size: 0.025,
        vertexColors: true, // Включаем цвета вершин (vertex colors)
        transparent: true,
        opacity: usesFragmentSculpture() && !prefersReducedMotion ? INTRO_ASSEMBLY_INITIAL_OPACITY : SPARK_OPACITY,
        blending: THREE.AdditiveBlending, // Эффект свечения при пересечении
        depthWrite: false, // Отключаем запись глубины, чтобы искры не имели черных ореолов
        map: createSparkTexture()
    });

    sparkParticles = new THREE.Points(geometry, material);
    scene.add(sparkParticles);
}

// --- Загрузка 3D модели бронзовой лошади ---
function loadModel() {
    const loader = new GLTFLoader();
    const modelPath = usesFragmentSculpture()
        ? '/laocoon/lady_justice-v3.glb'
        : '/laocoon/lady_justice_with_scales_and_sword.glb';

    loader.load(
        modelPath,
        (gltf) => {
            gltfModel = gltf.scene;

            // Создаем пивот-группу для идеального вращения вокруг геометрического центра модели без смещений
            modelPivot = new THREE.Group();
            scene.add(modelPivot);
            modelPivot.add(gltfModel);

            console.log('--- Lady Justice Model Loaded ---');

            // A V7 usa o caminho físico de transmissão do Three.js. Isso é
            // essencial para o fundo realmente atravessar o volume do modelo
            // (em vez de apenas receber um brilho que imita holograma).
            if (isRouteSeven()) {
                gltfModel.traverse((child) => {
                    if (!child.isMesh) return;
                    const sourceMaterials = Array.isArray(child.material) ? child.material : [child.material];
                    const glassMaterials = sourceMaterials.filter(Boolean).map((source) => {
                        const glass = new THREE.MeshPhysicalMaterial();
                        // MeshPhysicalMaterial.copy() pressupõe que a origem
                        // também possua todos os campos físicos. O GLB traz
                        // MeshStandardMaterial em vários submeshes; copiamos
                        // apenas a parte comum para não abortar o carregamento.
                        glass.name = source.name || 'V7 Liquid Glass';
                        if (source.color) glass.color.copy(source.color);
                        if (source.emissive) glass.emissive.copy(source.emissive);
                        glass.emissiveIntensity = source.emissiveIntensity ?? 0;
                        glass.map = source.map || null;
                        glass.normalMap = source.normalMap || null;
                        glass.roughnessMap = source.roughnessMap || null;
                        glass.metalnessMap = source.metalnessMap || null;
                        glass.aoMap = source.aoMap || null;
                        glass.emissiveMap = source.emissiveMap || null;
                        glass.alphaMap = source.alphaMap || null;
                        glass.vertexColors = source.vertexColors || false;
                        glass.flatShading = source.flatShading || false;
                        glass.transmission = 0.98;
                        glass.ior = 1.52;
                        glass.thickness = 1.2;
                        glass.attenuationColor.set('#3cc7e8');
                        glass.attenuationDistance = 3.4;
                        glass.dispersion = 0.22;
                        glass.clearcoat = 1.0;
                        glass.clearcoatRoughness = 0.018;
                        glass.metalness = 0;
                        glass.roughness = 0.045;
                        glass.transparent = false;
                        glass.depthWrite = true;
                        glass.side = THREE.DoubleSide;
                        glass.forceSinglePass = false;
                        return glass;
                    });
                    child.material = Array.isArray(child.material) ? glassMaterials : glassMaterials[0];
                });
            }

            gltfModel.traverse((child) => {
                if (child.isMesh) {
                    child.castShadow = !isRouteThree();
                    child.receiveShadow = !isRouteThree();
                    if (usesFragmentSculpture()) child.layers.set(1);

                    // A V3 parte de um acabamento fosco e claro, mais próximo de
                    // mármore; a V4 aplica bronze oxidado estático no shader.
                    const materials = Array.isArray(child.material) ? child.material : [child.material];
                    materials.filter(Boolean).forEach((material) => {
                        const initialRoughness = isRouteSeven() ? 0.018 : (isRouteFour() ? 0.36 : (isRouteThree() ? 0.72 : 0.42));
                        const initialMetalness = usesFragmentSculpture() ? (isRouteFour() ? 0.74 : 0.0) : 0.92;
                        material.roughness = initialRoughness;
                        material.metalness = initialMetalness;
                        material.flatShading = false;

                        if (usesFragmentSculpture() && material.color) {
                            // A V4 apresenta a Justiça inteira desde o primeiro
                            // frame. O bronze é estático nesta rota; a pátina
                            // animada continua exclusiva da V3, onde existe hover.
                            material.color.copy(isRouteSeven() ? glassModelColor : (isRouteFour() ? bronzeModelColor : neutralModelColor));
                            if (material.emissive) {
                                material.emissive.set(isRouteSeven() ? '#063b4b' : (isRouteFour() ? '#2b160c' : '#000000'));
                                material.emissiveIntensity = isRouteSeven() ? 0.04 : (isRouteFour() ? 0.18 : 0);
                            }
                            if (usesFragmentSculpture()) addBronzePatinaShader(material);
                            if (isRouteFour()) {
                                // O GLB traz COLOR_0 em alguns submeshes. Na
                                // V4 ele não deve multiplicar o bronze nem
                                // transformar uma parte da estátua em preto.
                                material.vertexColors = false;
                                material.map = null;
                                material.metalness = 0.78;
                                material.roughness = 0.38;
                                material.needsUpdate = true;
                            }
                        }

                        // Если у модели есть текстуры, они сохраняются
                        if (material.map) {
                            material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
                        }
                    });
                }
            });

            // Настройка анимаций (если они встроены в модель)
            if (gltf.animations && gltf.animations.length > 0) {
                mixer = new THREE.AnimationMixer(gltfModel);
                gltf.animations.forEach((clip) => {
                    mixer.clipAction(clip).play();
                });
                console.log('Анимации модели запущены!');
            }

            // Идеальное центрирование и масштабирование на сцене
            // 1. Сначала рассчитываем исходные размеры и масштабируем модель
            const boxInitial = new THREE.Box3().setFromObject(gltfModel);
            const sizeInitial = boxInitial.getSize(new THREE.Vector3());
            const maxDim = Math.max(sizeInitial.x, sizeInitial.y, sizeInitial.z);
            // Aumentamos discretamente a presença da estátua no closing frame
            // sem comprometer a leitura das quatro cenas.
            const targetScale = (usesFragmentSculpture() ? 4.0 : 3.7) / (maxDim > 0.0001 ? maxDim : 1);
            gltfModel.scale.setScalar(targetScale);

            // 2. Принудительно обновляем мировую матрицу, чтобы расчеты bounding box учитывали масштаб
            gltfModel.updateMatrixWorld(true);

            // 3. Вычисляем точный геометрический центр уже масштабированной модели
            const boxScaled = new THREE.Box3().setFromObject(gltfModel);
            const centerScaled = boxScaled.getCenter(new THREE.Vector3());

            console.log('Calculated Bounding Box Center (Scaled):', centerScaled);

            // 4. Смещаем масштабированную модель внутри пивота так, чтобы ее центр совпал с локальным началом пивота (0, 0, 0)
            gltfModel.position.sub(centerScaled);
            modelHoverSphereRadius = boxScaled.getBoundingSphere(new THREE.Sphere()).radius * 0.9;
            
            // 5. Немного опускаем сам пивот по Y для устойчивого положения на сцене
            modelPivot.position.y = MODEL_BASE_Y;

            // A estátua já está com escala e centro finais: é o momento certo
            // para decompor sua geometria real em cacos (ver a transição de
            // estilhaçamento mais abaixo, compartilhada por V3 e V4).
            if (usesFragmentSculpture()) buildShatterFragments();

            console.log('Applied Scale:', targetScale);
            document.body.classList.remove('webgl-loading');
        },
        undefined,
        (error) => {
            console.error('Erro ao carregar o modelo 3D da Justiça:', error);
            if (usesFragmentSculpture()) {
                releaseIntroSequence();
                if (sparkParticles?.material) sparkParticles.material.opacity = SPARK_OPACITY;
            }
            document.body.classList.add('model-load-error');
        }
    );
}

// --- Обработка ресайза окна ---
function onWindowResize() {
    sizes.width = window.innerWidth;
    sizes.height = window.innerHeight;

    camera.aspect = sizes.width / sizes.height;
    camera.updateProjectionMatrix();

    renderer.setSize(sizes.width, sizes.height);
    renderer.setPixelRatio(getPixelRatio());
    updateScrollMetrics();
    measureLayout();

    if (shaderUniforms) {
        shaderUniforms.uResolution.value.set(sizes.width, sizes.height);
    }
    if (glassBackgroundTarget) {
        const pixelRatio = renderer.getPixelRatio();
        glassBackgroundTarget.setSize(
            Math.floor(sizes.width * pixelRatio),
            Math.floor(sizes.height * pixelRatio)
        );
        glassBackgroundResolution.set(glassBackgroundTarget.width, glassBackgroundTarget.height);
    }
}

// --- Главный цикл анимации (Tick) ---
function animate() {
    requestAnimationFrame(animate);

    // Clamp para que uma frame longa (aba em segundo plano, GC) nunca teleporte
    // o lerp do scroll nem a integracao das particulas.
    const deltaTime = Math.min(clock.getDelta(), 1 / 30);

    // Обновление анимаций модели (если они есть)
    if (mixer && !prefersReducedMotion) {
        mixer.update(deltaTime);
    }

    // 1. Вычисляем целевой скролл с кроссбраузерной поддержкой (window.scrollY, pageYOffset, scrollTop)
    // A quarta cena conclui a primeira camada; o zoom final acontece somente
    // depois que a camada institucional e o footer terminam.
    const targetScroll = Math.max(0, Math.min(1, (scrollTop - metrics.trackTop) / metrics.trackLength));

    // Сглаживание зависит от частоты кадров, поэтому движение остается стабильным на разных устройствах.
    const scrollSmoothing = prefersReducedMotion ? 1 : 1 - Math.exp(-deltaTime * 12);
    currentScroll += (targetScroll - currentScroll) * scrollSmoothing;
    updateWarmScene(deltaTime);

    // Плавное сглаживание движения вращения 3D модели (эффект инерции)
    if (prefersReducedMotion) {
        mouseX = 0;
        mouseY = 0;
    } else {
        const mouseSmoothing = 1 - Math.exp(-deltaTime * 7);
        mouseX += (targetMouseX - mouseX) * mouseSmoothing;
        mouseY += (targetMouseY - mouseY) * mouseSmoothing;
    }

    // Плавное сглаживание внешнего кольца курсора (плавно догоняет внутренний курсор)
    if (dom.cursorOuter) {
        if (prefersReducedMotion) {
            outerCursorX = cursorX;
            outerCursorY = cursorY;
        } else {
            const cursorSmoothing = 1 - Math.exp(-deltaTime * 12);
            outerCursorX += (cursorX - outerCursorX) * cursorSmoothing;
            outerCursorY += (cursorY - outerCursorY) * cursorSmoothing;
        }
        dom.cursorOuter.style.left = `${outerCursorX}px`;
        dom.cursorOuter.style.top = `${outerCursorY}px`;
    }

    // Применяем легкий интерактивный наклон/вращение модели от движения мыши
    if (modelPivot) {
        modelPivot.rotation.y = mouseX * 0.25; // Легкий поворот влево-вправо (около 14 градусов)
        modelPivot.rotation.x = mouseY * 0.15; // Легкий наклон вверх-вниз (около 8 градусов)
    }

    // 2. Обновление и физика золотых искр с динамическим ускорением при скролле
    if (sparkParticles && !prefersReducedMotion && cinematicOnScreen) {
        const positions = sparkParticles.geometry.attributes.position.array;
        const time = clock.getElapsedTime();
        
        // Вычисляем интенсивность скролла (скорость прокрутки)
        const scrollVelocity = Math.abs(targetScroll - currentScroll);
        // При быстром скролле искры завихряются и летят намного динамичнее (эффект пробуждения монумента!)
        const speedMultiplier = 1.0 + scrollVelocity * 9.0;
        const turbulence = scrollVelocity * 0.8;

        for (let i = 0; i < sparkCount; i++) {
            const idx = i * 3;
            const data = sparkData[i];

            // 1. Движение вверх (по Y) + разлет в стороны (по X и Z)
            positions[idx] += data.speedX * deltaTime * speedMultiplier;
            positions[idx + 1] += data.speedY * deltaTime * speedMultiplier;
            positions[idx + 2] += data.speedZ * deltaTime * speedMultiplier;

            // 2. Мягкое покачивание (по X и Z) + турбулентность от скролла
            const currentSway = data.swayRadius * (1.0 + turbulence * 4.0);
            positions[idx] += Math.sin(time * data.swaySpeed + data.phase) * currentSway * deltaTime;
            positions[idx + 2] += Math.cos(time * data.swaySpeed + data.phase) * currentSway * deltaTime;

            // 3. Возврат вниз, если искра улетела слишком высоко или вышла за горизонтальные границы (круговорот искр)
            if (positions[idx + 1] > 3.0 || Math.abs(positions[idx]) > 3.5 || Math.abs(positions[idx + 2]) > 3.5) {
                positions[idx + 1] = -2.5; // Сбрасываем под модель
                positions[idx] = (Math.random() - 0.5) * 3.0; // Спавним ближе к центру, чтобы они расширялись при подъеме
                positions[idx + 2] = (Math.random() - 0.5) * 3.0;
            }
        }
        sparkParticles.geometry.attributes.position.needsUpdate = true;
    }

    // 3. Плавная и стабильная круговая траектория облета (100% видимость модели!)
    // 1. Облет вокруг модели на 360 градусов (от 0 до 2*PI)
    const orbitProgress = Math.min(currentScroll, 1);
    const phi = orbitProgress * Math.PI * 2.0;
    
    // 2. Умеренный наклон по высоте (высота колеблется в безопасном диапазоне от 0.35 до 1.15)
    const y = 0.35 + Math.sin(orbitProgress * Math.PI) * 0.8;
    
    // 3. Увеличенный безопасный радиус облета для предотвращения вхождения камеры внутрь модели
    let radius = 4.2 - Math.sin(orbitProgress * Math.PI) * 0.6;
    
    // 4. Динамическое смещение кадра для первого экрана (освобождаем место слева под колонки текста)
    // Используем косинусоидальную интерполяцию (ease-in-out) для идеальной плавности без резких остановок
    let transitionProgress = Math.min(1.0, currentScroll / 0.28); // 0.28 - начало второго слайда
    let easeFactor = (Math.cos(transitionProgress * Math.PI) + 1.0) * 0.5; // от 1.0 плавно до 0.0
    const lookAtXOffset = (isRouteThree() ? -1.15 : -0.9) * easeFactor;
    const targetLookAt = new THREE.Vector3(lookAtXOffset, -0.15, 0); // Направляем взгляд на центр, с учетом сдвига

    // Estilhaçamento (V3/V4): a câmera primeiro assenta num retrato fixo (sem
    // órbita) e só depois o modelo se parte em cacos reais de geometria que
    // voam para fora, enquanto um caco-herói recebe um hiper zoom e lava para
    // branco. Ver getShatterTransitionProgress() e updateShatterFragments().
    const shatterRaw = getShatterTransitionProgress();
    const settleT = Math.min(1, shatterRaw / 0.3);
    const settleEase = settleT * settleT * (3 - 2 * settleT);
    if (settleEase > 0) {
        radius = THREE.MathUtils.lerp(radius, 2.1, settleEase);
        targetLookAt.lerp(new THREE.Vector3(0, 0.75, 0.02), settleEase);
    }
    const shatterProgress = Math.max(0, Math.min(1, (shatterRaw - 0.3) / 0.7));
    const shatterEase = shatterProgress * shatterProgress * (3 - 2 * shatterProgress);

    // Depois do slogan, a câmera abandona a órbita e encontra o rosto da Justiça.
    const finalProgress = getClosingProgress();
    const finalEase = finalProgress * finalProgress * (3 - 2 * finalProgress);

    // O slogan só entra no último frame, quando o scroll já chegou ao fim real.
    // Durante a aproximação, a estátua conduz a narrativa sozinha.
    if (dom.closingSlogan) {
        dom.closingSlogan.style.opacity = finalProgress >= 1 ? '1' : '0';
    }

    if (finalEase > 0) {
        radius = THREE.MathUtils.lerp(radius, 2.05, finalEase);
        targetLookAt.lerp(new THREE.Vector3(0, 0.72, 0), finalEase);
    }

    // Aumenta e eleva a estátua apenas no encerramento, mantendo as cenas anteriores intactas.
    if (modelPivot) {
        modelPivot.scale.setScalar(1 + finalEase * 0.07);
        modelPivot.position.y = MODEL_BASE_Y + finalEase * 0.3;
    }

    // Recalculamos a posição depois do ajuste do raio para que o zoom seja aplicado de fato.
    const x = radius * Math.sin(phi);
    const z = radius * Math.cos(phi);
    // Ведем камеру по красивой сглаженной скролл-траектории с повышенной плавностью
    const targetPos = new THREE.Vector3(x, y, z);
    // targetPos ja deriva de currentScroll, que e o valor suavizado. Um segundo
    // lerp em cascata so adicionaria latencia (~700ms) sem ganho visual.
    camera.position.copy(targetPos);

    camera.lookAt(targetLookAt); // Жестко наводим камеру на модель для 100% центрирования и блокируем взгляд на ней

    // Обновление фонового шейдера
    if (shaderUniforms) {
        shaderUniforms.uTime.value = prefersReducedMotion ? 0 : clock.getElapsedTime();
        shaderUniforms.uMouse.value.set(mouseX, -mouseY);
        shaderUniforms.uScroll.value = currentScroll;
    }

    // O indicador de progresso segue o scroll bruto, nao o valor suavizado.
    updateSlides(targetScroll);

    // Обновление движения кружков на декоративной сетке
    updateGridDots(currentScroll);

    // Плавно меняем форму второй визуальной плоскости по мере ее появления
    updateProfessionalLayer();

    // O raycast é amostrado no máximo a 30 Hz e depois da câmera/pivô terem
    // sido atualizados, evitando custo de triângulos em cada pointermove.
    processModelHover(deltaTime);

    // Primeiro deixa a entrada terminar. Depois, o mesmo sistema assume a
    // explosão ligada ao scroll, sem duas animações disputarem os transforms.
    // Ao entrar no closing frame, os cacos fazem o caminho inverso: a estátua
    // se remonta antes de o slogan aparecer.
    updateIntroAssembly(deltaTime);
    if (!introAssemblyActive) {
        if (usesFragmentSculpture() && finalProgress > 0.001) {
            if (!exitAssemblyStarted) startExitAssembly();
            updateExitAssembly(deltaTime);
        } else {
            if (exitAssemblyStarted) resetExitAssembly();
            updateShatterFragments(shatterEase);
        }
    }

    // Рендеринг сцены
    if (cinematicOnScreen) {
        if (isRouteSeven() && glassBackgroundTarget) {
            // Passe óptico: captura apenas o fundo e as partículas. O modelo
            // vive na layer 1, portanto não contamina a própria refração.
            camera.layers.set(0);
            renderer.setRenderTarget(glassBackgroundTarget);
            renderer.clear();
            renderer.render(scene, camera);
            renderer.setRenderTarget(null);
            camera.layers.enable(1);
        }
        renderer.render(scene, camera);
    }
}

// --- Decompõe a geometria real do modelo em cacos (V3/V4, uma vez, após o load) ---
// Para cada mesh original: agrupa seus triângulos por partição de Voronoi 3D
// (distância ao ponto-semente mais próximo) e constrói uma BufferGeometry
// independente por grupo — um "caco" de verdade, com a própria malha, que
// pode ser transladado/rotacionado/escalado sem afetar os outros. O caco mais
// próximo da região do rosto vira o caco-herói (ver updateShatterFragments).
function buildShatterFragments() {
    if (!gltfModel) return;

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const centroid = new THREE.Vector3();
    const edge1 = new THREE.Vector3();
    const edge2 = new THREE.Vector3();
    const triCross = new THREE.Vector3();

    // O caco-herói NÃO pode ser sorteado entre as células de Voronoi: numa
    // malha densa elas saem grandes e esparramadas (medido: fill mediano de
    // ~0.10, e nenhuma célula sólida perto da cabeça), o que dava aquele
    // fiapo atravessando a tela. Em vez disso, recortamos de propósito uma
    // esfera na altura do ROSTO e usamos esses triângulos como o herói.
    gltfModel.updateMatrixWorld(true);
    const modelBox = new THREE.Box3().setFromObject(gltfModel);
    const modelSize = modelBox.getSize(new THREE.Vector3());
    // A estátua ergue a balança acima da cabeça, então o rosto não é o topo
    // da bounding box: fica por volta de 83% da altura.
    const faceWorld = new THREE.Vector3(
        (modelBox.min.x + modelBox.max.x) / 2,
        modelBox.min.y + modelSize.y * 0.83,
        (modelBox.min.z + modelBox.max.z) / 2
    );
    const faceRadiusWorld = modelSize.y * 0.075;
    const faceCandidates = [];

    gltfModel.traverse((child) => {
        if (!child.isMesh || !child.parent) return;

        const sourceGeom = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        const posAttr = sourceGeom.getAttribute('position');
        const triCount = Math.floor(posAttr.count / 3);
        if (triCount < 1) return;

        // O GLB da V3 tem 54 meshes; um número fixo de sementes por mesh
        // geraria centenas de draw calls em peças minúsculas. Escala com a
        // densidade de triângulos, entre 1 e 14 cacos por peça.
        const seedCount = Math.max(1, Math.min(14, Math.round(triCount / 250)));

        sourceGeom.computeBoundingBox();
        const bbox = sourceGeom.boundingBox;
        // A distância de explosão precisa ser proporcional ao tamanho LOCAL
        // de cada mesh (que varia de peça pra peça no GLB) — um valor fixo em
        // unidades absolutas faria alguns cacos sumirem instantaneamente e
        // outros mal se moverem.
        const meshDiagonal = bbox.getSize(new THREE.Vector3()).length() || 1;
        const seeds = [];
        for (let i = 0; i < seedCount; i++) {
            seeds.push(new THREE.Vector3(
                THREE.MathUtils.lerp(bbox.min.x, bbox.max.x, Math.random()),
                THREE.MathUtils.lerp(bbox.min.y, bbox.max.y, Math.random()),
                THREE.MathUtils.lerp(bbox.min.z, bbox.max.z, Math.random())
            ));
        }

        // Balde extra (índice seedCount) reservado ao recorte do rosto.
        const faceBucketIndex = seedCount;
        const buckets = Array.from({ length: seedCount + 1 }, () => []);
        const meshWorldScale = child.getWorldScale(new THREE.Vector3()).x || 1;
        const faceLocal = child.worldToLocal(faceWorld.clone());
        const faceRadiusLocalSq = Math.pow(faceRadiusWorld / meshWorldScale, 2);

        for (let t = 0; t < triCount; t++) {
            const i0 = t * 3;
            const i1 = t * 3 + 1;
            const i2 = t * 3 + 2;
            a.fromBufferAttribute(posAttr, i0);
            b.fromBufferAttribute(posAttr, i1);
            c.fromBufferAttribute(posAttr, i2);
            centroid.copy(a).add(b).add(c).divideScalar(3);

            // Dentro da esfera do rosto o triângulo sai do Voronoi e vai para
            // o recorte do herói — assim não existe geometria duplicada.
            if (centroid.distanceToSquared(faceLocal) <= faceRadiusLocalSq) {
                buckets[faceBucketIndex].push(i0, i1, i2);
                continue;
            }

            let nearest = 0;
            let nearestDist = Infinity;
            for (let s = 0; s < seedCount; s++) {
                const d = centroid.distanceToSquared(seeds[s]);
                if (d < nearestDist) {
                    nearestDist = d;
                    nearest = s;
                }
            }
            buckets[nearest].push(i0, i1, i2);
        }

        // Grupo-espelho: replica a transform local do mesh original, para que
        // seus cacos nasçam exatamente no lugar certo dentro da hierarquia.
        const meshGroup = new THREE.Group();
        meshGroup.position.copy(child.position);
        meshGroup.quaternion.copy(child.quaternion);
        meshGroup.scale.copy(child.scale);
        meshGroup.visible = false;
        child.parent.add(meshGroup);
        shatterMeshGroups.push(meshGroup);
        shatterOriginalMeshes.push(child);

        const baseMaterial = Array.isArray(child.material) ? child.material[0] : child.material;
        // TODOS os atributos precisam ir junto — o GLB da V3 tem COLOR_0
        // (cor por vértice) e o material usa vertexColors: um caco sem esse
        // atributo multiplica a cor por zero e fica preto.
        const attributeNames = Object.keys(sourceGeom.attributes);

        buckets.forEach((indices, bucketIndex) => {
            if (!indices.length) return;

            const fragGeom = new THREE.BufferGeometry();
            attributeNames.forEach((name) => {
                const src = sourceGeom.getAttribute(name);
                const itemSize = src.itemSize;
                const out = new src.array.constructor(indices.length * itemSize);
                for (let k = 0; k < indices.length; k++) {
                    const base = indices[k] * itemSize;
                    for (let cmp = 0; cmp < itemSize; cmp++) {
                        out[k * itemSize + cmp] = src.array[base + cmp];
                    }
                }
                fragGeom.setAttribute(name, new THREE.BufferAttribute(out, itemSize, src.normalized));
            });
            if (!fragGeom.getAttribute('normal')) fragGeom.computeVertexNormals();

            // Normal média do caco: usada para virar o caco-herói de frente
            // para a câmera no hiper zoom (uma lasca vista de perfil é uma
            // linha, não cobriria a tela por mais que escalasse).
            const normalAttr = fragGeom.getAttribute('normal');
            const avgNormal = new THREE.Vector3();
            for (let k = 0; k < normalAttr.count; k++) {
                avgNormal.x += normalAttr.getX(k);
                avgNormal.y += normalAttr.getY(k);
                avgNormal.z += normalAttr.getZ(k);
            }
            if (avgNormal.lengthSq() < 1e-8) avgNormal.set(0, 0, 1);
            avgNormal.normalize();

            // Recentraliza o caco no próprio centroide, para girar/escalar em
            // torno do seu centro — não do centro do mesh inteiro.
            fragGeom.computeBoundingSphere();
            const centerOffset = fragGeom.boundingSphere.center.clone();
            fragGeom.translate(-centerOffset.x, -centerOffset.y, -centerOffset.z);

            // Métricas de FORMA, medidas no plano perpendicular à normal média
            // (ou seja: como a peça se vê de frente). Um fiapo comprido — elo
            // de corrente, borda de pano — tem raio grande e área quase zero:
            // escalado pelo raio ele vira um risco branco atravessando a tela
            // em vez de cobri-la. `fill` (área preenchida / área do disco)
            // separa lasca sólida de fiapo, e `projRadius` é o raio que
            // realmente importa para dimensionar o hiper zoom.
            const fragPos = fragGeom.getAttribute('position');
            const fragTris = Math.floor(fragPos.count / 3);
            let projArea = 0;
            let projRadiusSq = 0;
            let depthExtent = 0;
            for (let t = 0; t < fragTris; t++) {
                a.fromBufferAttribute(fragPos, t * 3);
                b.fromBufferAttribute(fragPos, t * 3 + 1);
                c.fromBufferAttribute(fragPos, t * 3 + 2);
                edge1.subVectors(b, a);
                edge2.subVectors(c, a);
                triCross.crossVectors(edge1, edge2);
                // |cross . n| / 2 é exatamente a área do triângulo projetada
                // no plano perpendicular a n.
                projArea += Math.abs(triCross.dot(avgNormal)) * 0.5;
                for (const v of [a, b, c]) {
                    const along = v.dot(avgNormal);
                    projRadiusSq = Math.max(projRadiusSq, v.lengthSq() - along * along);
                    depthExtent = Math.max(depthExtent, Math.abs(along));
                }
            }
            const projRadius = Math.sqrt(Math.max(projRadiusSq, 0));
            const fill = projRadius > 1e-6
                ? projArea / (Math.PI * projRadius * projRadius)
                : 0;

            const fragMaterial = baseMaterial.clone();
            fragMaterial.transparent = true;
            // Material.copy() nem sempre preserva hooks de shader custom
            // atribuídos como propriedade solta; reatribuímos por garantia,
            // senão os cacos perderiam o patina shader da rota.
            fragMaterial.onBeforeCompile = baseMaterial.onBeforeCompile;

            const mesh = new THREE.Mesh(fragGeom, fragMaterial);
            mesh.position.copy(centerOffset);
            mesh.frustumCulled = false;
            // As rotas com cacos iluminam o modelo com uma luz de preenchimento dedicada só
            // na layer 1 (ver modelFill em createDramaticLighting). Sem isso
            // os cacos perdem essa contribuição e ficam visivelmente escuros
            // comparados ao mesh original.
            mesh.layers.set(1);
            meshGroup.add(mesh);

            const entry = {
                mesh,
                material: fragMaterial,
                homeGroup: meshGroup,
                basePosition: centerOffset.clone(),
                localRadius: fragGeom.boundingSphere.radius || 0.05,
                projRadius,
                fill,
                depthExtent,
                triCount: fragTris,
                avgNormal,
                baseColor: fragMaterial.color ? fragMaterial.color.clone() : null,
                baseEmissive: fragMaterial.emissive ? fragMaterial.emissive.clone() : null,
                baseDepthTest: fragMaterial.depthTest,
                baseDepthWrite: fragMaterial.depthWrite,
                dir: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
                spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2.6),
                distance: meshDiagonal * (0.5 + Math.random() * 0.9),
                introDelay: 0,
                introStartPosition: null,
                introStartQuat: null,
                isHero: false
            };
            shatterFragments.push(entry);
            if (bucketIndex === faceBucketIndex) faceCandidates.push(entry);
        });
    });

    if (!shatterFragments.length) return;

    // Os grupos-espelho e cacos acabaram de entrar na cena: força a
    // propagação de matrixWorld antes de qualquer leitura de posição mundial,
    // senão getWorldPosition() abaixo usaria matrizes obsoletas.
    gltfModel.updateMatrixWorld(true);

    // O herói é o recorte do rosto (esfera cravada em ~83% da altura, lá em
    // cima). Se mais de uma malha cruzar a esfera da cabeça (cabelo, venda,
    // pescoço), fica com a que tem mais geometria lá dentro.
    let heroEntry = null;
    faceCandidates.forEach((entry) => {
        if (!heroEntry || entry.triCount > heroEntry.triCount) heroEntry = entry;
    });

    // Rede de segurança: se a esfera do rosto não pegar nada (modelo trocado,
    // proporções diferentes), cai no caco mais sólido perto daquela altura.
    if (!heroEntry) {
        let heroScore = -Infinity;
        shatterFragments.forEach((entry) => {
            if (entry.triCount < 40) return;
            const p = entry.mesh.getWorldPosition(new THREE.Vector3());
            const near = 1 / (1 + p.distanceTo(faceWorld) / (modelSize.y * 0.12));
            const score = Math.min(entry.fill, 1) * near;
            if (score > heroScore) {
                heroScore = score;
                heroEntry = entry;
            }
        });
    }
    if (!heroEntry) heroEntry = shatterFragments[0];
    heroEntry.isHero = true;
    heroEntry.mesh.renderOrder = 999;
    heroEntry.reparented = false;
    // O caco-herói NUNCA troca de material: ele continua sendo a peça real
    // do modelo (mesma malha, mesmas cores de vértice, mesma luz da cena) do
    // começo ao fim. Trocar por um MeshBasicMaterial branco transformava a
    // lasca num recorte de papel chapado, sem relevo nem mármore. O branco
    // vem de acender a própria pedra (emissivo, ver updateHeroFragment).

    // Gira a GEOMETRIA do caco-herói para que a normal média vire o +z local,
    // compensando na quaternion do mesh para ele continuar no lugar certo
    // dentro da estátua montada. Com isso, no hiper zoom: (a) a peça encara a
    // câmera com quaternion identidade, e (b) o achatamento em z acontece
    // exatamente na direção do olhar — invisível na silhueta, mas essencial:
    // sem ele, uma peça escalada dezenas de vezes atravessa o near plane e
    // aparece rasgada/furada bem no clímax.
    const alignQuat = new THREE.Quaternion().setFromUnitVectors(
        heroEntry.avgNormal,
        new THREE.Vector3(0, 0, 1)
    );
    heroEntry.mesh.geometry.applyQuaternion(alignQuat);
    heroEntry.mesh.geometry.computeBoundingSphere();
    heroEntry.localRadius = heroEntry.mesh.geometry.boundingSphere.radius || heroEntry.localRadius;
    heroEntry.mesh.quaternion.copy(alignQuat).invert();
    heroEntry.restQuat = heroEntry.mesh.quaternion.clone();

    // Clarão: um plano branco puro colado na câmera, ATRÁS do caco (ver
    // renderOrder abaixo). Medindo a cobertura real em NDC, um caco de
    // verdade nunca fecha 100% da tela sozinho — sobram recortes na borda e
    // furos internos (olho, mecha de cabelo), e aumentar a escala só
    // aumenta os furos. Então o plano preenche esses vãos por trás enquanto
    // a pedra real continua na frente: a luz "vaza" pelos buracos do caco em
    // vez de uma chapa branca cobrir a peça.
    heroEntry.flashPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
            color: 0xffffff,
            toneMapped: false,
            depthTest: false,
            depthWrite: false,
            transparent: true,
            opacity: 0
        })
    );
    // Abaixo do caco (999) e acima dos demais cacos (0): com depthTest
    // desligado nos dois, é a ordem de desenho que decide quem fica na frente.
    heroEntry.flashPlane.renderOrder = 998;
    heroEntry.flashPlane.frustumCulled = false;
    heroEntry.flashPlane.visible = false;

    shatterReady = true;

    // Na V4 a primeira camada apresenta a Justiça inteira. Os mesmos cacos
    // ficam preparados, mas só entram em cena quando a camada institucional
    // termina e o closing começa — a montagem pedida para a saída da segunda
    // camada.
    if (isRouteFour()) {
        releaseIntroSequence();
        if (sparkParticles?.material) sparkParticles.material.opacity = SPARK_OPACITY;
        return;
    }

    startIntroAssembly();
}

// Cubic-bezier temporal de verdade: resolve x(t) para obter y(t), como o
// easing de CSS, em vez de aplicar apenas uma curva cúbica aproximada em y.
function cubicBezierCoordinate(t, p1, p2) {
    const inverse = 1 - t;
    return 3 * inverse * inverse * t * p1 + 3 * inverse * t * t * p2 + t * t * t;
}

function cubicBezierDerivative(t, p1, p2) {
    const inverse = 1 - t;
    return 3 * inverse * inverse * p1 + 6 * inverse * t * (p2 - p1) + 3 * t * t * (1 - p2);
}

function cubicBezierEase(t, curve) {
    const target = Math.max(0, Math.min(1, t));
    if (target === 0 || target === 1) return target;

    let parameter = target;
    for (let iteration = 0; iteration < 5; iteration++) {
        const slope = cubicBezierDerivative(parameter, curve.x1, curve.x2);
        if (Math.abs(slope) < 1e-6) break;
        parameter -= (cubicBezierCoordinate(parameter, curve.x1, curve.x2) - target) / slope;
        parameter = Math.max(0, Math.min(1, parameter));
    }

    return cubicBezierCoordinate(parameter, curve.y1, curve.y2);
}

function startIntroAssembly() {
    if (!usesFragmentSculpture() || !shatterReady) return;

    releaseIntroSequence();

    if (prefersReducedMotion) {
        if (sparkParticles?.material) sparkParticles.material.opacity = SPARK_OPACITY;
        return;
    }

    introAssemblyActive = true;
    introAssemblyElapsed = 0;
    shatterFragmentsVisible = true;
    shatterMeshGroups.forEach((group) => { group.visible = true; });
    shatterOriginalMeshes.forEach((mesh) => { mesh.visible = false; });

    shatterFragments.forEach((entry) => {
        // O campo inicial fica perto do volume da estátua para que todos os
        // cacos já estejam no enquadramento — sem aparecerem pela borda.
        const spread = 1.05 + Math.random() * 0.45;
        const startRotation = 0.8 + Math.random() * 0.8;
        // Stagger mínimo: dá organicidade sem fazer as primeiras peças
        // demorarem a aparecer depois que o texto já começou.
        entry.introDelay = Math.random() * 0.06;
        entry.introStartPosition = entry.basePosition.clone().addScaledVector(entry.dir, entry.distance * spread);
        entry.introStartQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            entry.spin.x * startRotation,
            entry.spin.y * startRotation,
            entry.spin.z * startRotation
        ));
        entry.mesh.position.copy(entry.introStartPosition);
        entry.mesh.quaternion.copy(entry.introStartQuat);
        entry.mesh.scale.setScalar(1);
        // Os fragmentos começam invisíveis e ganham presença junto com a
        // aproximação, evitando que a montagem pareça um aparecimento brusco.
        entry.material.opacity = INTRO_ASSEMBLY_INITIAL_OPACITY;
        entry.mesh.visible = true;
    });
}

function updateIntroAssembly(deltaTime) {
    if (!introAssemblyActive || !shatterReady) return;

    introAssemblyElapsed += deltaTime;
    const progress = Math.max(0, Math.min(1, introAssemblyElapsed / INTRO_ASSEMBLY_DURATION));
    const introEase = cubicBezierEase(progress, INTRO_ASSEMBLY_BEZIER);

    if (sparkParticles?.material) {
        sparkParticles.material.opacity = THREE.MathUtils.lerp(
            INTRO_ASSEMBLY_INITIAL_OPACITY,
            SPARK_OPACITY,
            introEase
        );
    }

    shatterFragments.forEach((entry) => {
        const localProgress = Math.max(0, Math.min(1,
            (progress - entry.introDelay) / (1 - entry.introDelay)
        ));
        const eased = cubicBezierEase(localProgress, INTRO_ASSEMBLY_BEZIER);
        entry.mesh.position.lerpVectors(entry.introStartPosition, entry.basePosition, eased);
        entry.mesh.quaternion.slerpQuaternions(entry.introStartQuat, entry.restQuat || new THREE.Quaternion(), eased);
        entry.material.opacity = THREE.MathUtils.lerp(INTRO_ASSEMBLY_INITIAL_OPACITY, 1, eased);
    });

    if (progress < 1) return;

    introAssemblyActive = false;
    shatterFragmentsVisible = false;
    shatterMeshGroups.forEach((group) => { group.visible = false; });
    shatterOriginalMeshes.forEach((mesh) => { mesh.visible = true; });
    shatterFragments.forEach((entry) => {
        entry.mesh.position.copy(entry.basePosition);
        entry.mesh.quaternion.copy(entry.restQuat || new THREE.Quaternion());
        entry.material.opacity = 1;
        entry.mesh.visible = false;
    });
}

// A segunda montagem acontece na entrada do closing frame, depois que a
// camada institucional terminou. Ela parte do mesmo campo de cacos da
// transição anterior, mas usa uma duração própria para continuar legível
// mesmo quando o usuário chega ao fechamento com um scroll rápido.
function startExitAssembly() {
    if (!usesFragmentSculpture() || !shatterReady || exitAssemblyStarted) return;

    exitAssemblyStarted = true;
    exitAssemblyElapsed = 0;

    // No reduced motion, o mesh original continua disponível e a cena não
    // cria uma montagem falsa só para depois escondê-la.
    if (prefersReducedMotion) return;

    exitAssemblyActive = true;
    shatterFragmentsVisible = true;
    shatterMeshGroups.forEach((group) => { group.visible = true; });
    shatterOriginalMeshes.forEach((mesh) => { mesh.visible = false; });

    shatterFragments.forEach((entry) => {
        const spread = 1.12 + Math.random() * 0.48;
        const startRotation = 0.8 + Math.random() * 0.8;
        entry.exitDelay = Math.random() * 0.14;
        entry.exitStartPosition = entry.basePosition.clone().addScaledVector(
            entry.dir,
            entry.distance * spread
        );
        entry.exitStartQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            entry.spin.x * startRotation,
            entry.spin.y * startRotation,
            entry.spin.z * startRotation
        ));
        entry.mesh.position.copy(entry.exitStartPosition);
        entry.mesh.quaternion.copy(entry.exitStartQuat);
        entry.mesh.scale.setScalar(1);
        entry.material.opacity = EXIT_ASSEMBLY_INITIAL_OPACITY;
        entry.mesh.visible = true;
    });
}

function updateExitAssembly(deltaTime) {
    if (!exitAssemblyActive || !shatterReady) return;

    exitAssemblyElapsed += deltaTime;
    const progress = Math.max(0, Math.min(1, exitAssemblyElapsed / EXIT_ASSEMBLY_DURATION));

    shatterFragments.forEach((entry) => {
        const delay = entry.exitDelay || 0;
        const localProgress = Math.max(0, Math.min(1,
            (progress - delay) / (1 - delay)
        ));
        const eased = cubicBezierEase(localProgress, EXIT_ASSEMBLY_BEZIER);
        entry.mesh.position.lerpVectors(entry.exitStartPosition, entry.basePosition, eased);
        entry.mesh.quaternion.slerpQuaternions(
            entry.exitStartQuat,
            entry.restQuat || new THREE.Quaternion(),
            eased
        );
        entry.material.opacity = THREE.MathUtils.lerp(
            EXIT_ASSEMBLY_INITIAL_OPACITY,
            1,
            eased
        );
    });

    if (progress < 1) return;

    exitAssemblyActive = false;
    shatterFragmentsVisible = false;
    shatterMeshGroups.forEach((group) => { group.visible = false; });
    shatterOriginalMeshes.forEach((mesh) => { mesh.visible = true; });
    shatterFragments.forEach((entry) => {
        entry.mesh.position.copy(entry.basePosition);
        entry.mesh.quaternion.copy(entry.restQuat || new THREE.Quaternion());
        entry.mesh.scale.setScalar(1);
        entry.material.opacity = 1;
        entry.mesh.visible = false;
    });
}

// Se o usuário volta para a camada institucional antes de concluir o
// fechamento, devolve tudo ao estado de espera para a próxima entrada.
function resetExitAssembly() {
    if (!exitAssemblyStarted) return;

    exitAssemblyActive = false;
    exitAssemblyStarted = false;
    exitAssemblyElapsed = 0;
    shatterFragmentsVisible = false;
    shatterMeshGroups.forEach((group) => { group.visible = false; });
    shatterOriginalMeshes.forEach((mesh) => { mesh.visible = true; });
    shatterFragments.forEach((entry) => {
        entry.mesh.position.copy(entry.basePosition);
        entry.mesh.quaternion.copy(entry.restQuat || new THREE.Quaternion());
        entry.mesh.scale.setScalar(1);
        entry.material.opacity = 1;
        entry.mesh.visible = false;
    });
}

// Alterna a visibilidade entre o modelo original e os cacos, e anima cada
// caco: os comuns voam para fora com leve rotação e somem; o caco-herói
// cresce (hiper zoom) e sua cor lava para branco, cobrindo a tela inteira.
function updateShatterFragments(progress) {
    if (!shatterReady) return;

    const show = progress > 0.001;
    if (show !== shatterFragmentsVisible) {
        shatterFragmentsVisible = show;
        shatterMeshGroups.forEach((group) => { group.visible = show; });
        shatterOriginalMeshes.forEach((mesh) => { mesh.visible = !show; });
        // Se o usuário rolar de volta antes do fim, o caco-herói pode já ter
        // sido reparentado para a câmera — precisa voltar pro lugar dele,
        // senão fica preso na frente da lente mesmo com a cena "escondida".
        if (!show) {
            const hero = shatterFragments.find((entry) => entry.isHero);
            if (hero) resetHeroFragment(hero);
        }
    }
    if (!show) return;

    shatterFragments.forEach((entry) => {
        const { mesh, material, basePosition, isHero } = entry;

        if (isHero) {
            updateHeroFragment(entry, progress);
            return;
        }

        mesh.position.copy(basePosition).addScaledVector(entry.dir, progress * entry.distance);
        mesh.rotation.set(entry.spin.x * progress, entry.spin.y * progress, entry.spin.z * progress);
        const fade = 1 - Math.min(1, Math.max(0, (progress - 0.55) / 0.45));
        material.opacity = fade;
        mesh.visible = fade > 0.02;
    });
}

// O caco-herói é reparentado para a câmera (herança de transform world-space
// preservada no instante da troca, sem "pulo") e então animado só em espaço
// de câmera: posição e escala convergem para valores calculados a partir do
// FOV/aspect, garantindo cobertura de 100% da tela por construção — não por
// "escalar bastante e torcer". Perto do fim, o material vira um branco sem
// luz (imune a tonemapping), garantindo branco puro e "iluminado" de verdade.
// O herói entra cedo na explosão para que o zoom seja uma ação legível, não
// um detalhe que só aparece no último instante.
const HERO_REPARENT_AT = 0.04;
const HERO_FILL_DISTANCE = 0.6;

// Devolve o caco-herói pro lugar dele no modelo, caso o usuário role de volta
// antes da transição terminar (senão ele fica preso na frente da câmera).
function resetHeroFragment(entry) {
    if (!entry.reparented) return;

    entry.homeGroup.add(entry.mesh);
    entry.mesh.position.copy(entry.basePosition);
    // restQuat compensa o giro aplicado à geometria no build (ver
    // buildShatterFragments); identidade deixaria a peça torta ao voltar.
    entry.mesh.quaternion.copy(entry.restQuat || new THREE.Quaternion());
    entry.mesh.scale.setScalar(1);
    entry.mesh.material = entry.material;
    entry.material.depthTest = entry.baseDepthTest;
    entry.material.depthWrite = entry.baseDepthWrite;
    if (entry.baseColor && entry.material.color) {
        entry.material.color.copy(entry.baseColor);
    }
    if (entry.baseEmissive && entry.material.emissive) {
        entry.material.emissive.copy(entry.baseEmissive);
        entry.material.emissiveIntensity = 0;
    }
    if (entry.flashPlane) {
        entry.flashPlane.visible = false;
        entry.flashPlane.material.opacity = 0;
        if (entry.flashPlane.parent) entry.flashPlane.parent.remove(entry.flashPlane);
    }
    entry.reparented = false;
}

function updateHeroFragment(entry, progress) {
    const { mesh } = entry;
        // O modelo montado esconde os meshes dos cacos ao terminar a entrada;
    // diferente dos cacos comuns, o herói não passa pelo ramo que atualiza
    // `mesh.visible`. Reative-o aqui antes do zoom para ele nunca ficar
    // invisível quando a explosão do scroll começar.
    mesh.visible = true;

    if (!entry.reparented && progress > HERO_REPARENT_AT) {
        entry.reparented = true;

        camera.updateMatrixWorld(true);
        const worldPos = mesh.getWorldPosition(new THREE.Vector3());
        const worldQuat = mesh.getWorldQuaternion(new THREE.Quaternion());
        const worldScale = mesh.getWorldScale(new THREE.Vector3());

        camera.add(mesh);
        camera.updateMatrixWorld(true);

        mesh.position.copy(camera.worldToLocal(worldPos));
        const camWorldQuatInverse = camera.getWorldQuaternion(new THREE.Quaternion()).invert();
        mesh.quaternion.copy(camWorldQuatInverse).multiply(worldQuat);
        mesh.scale.copy(worldScale);

        // Uma vez destacado, o herói precisa ficar à frente dos cacos que
        // continuam voando. Sem isso o depth buffer pode escondê-lo até que
        // já esteja grande demais para a expansão ser percebida.
        entry.material.depthTest = false;
        entry.material.depthWrite = false;

        entry.camStartPos = mesh.position.clone();
        entry.camStartScale = mesh.scale.x;
        entry.camStartQuat = mesh.quaternion.clone();
        // A geometria já foi girada no build para que a normal média seja o
        // +z local, então "de frente pra lente" é simplesmente a identidade.
        entry.camTargetQuat = new THREE.Quaternion();

        const fovRad = THREE.MathUtils.degToRad(camera.fov);
        const visibleHeight = 2 * HERO_FILL_DISTANCE * Math.tan(fovRad / 2);
        // Uma viewport de altura zero (aba oculta, rotação de tela, iframe
        // ainda sem layout) deixa camera.aspect NaN — e um NaN aqui propaga
        // para a escala do mesh, que simplesmente desaparece da cena sem
        // erro nenhum. Melhor cair num aspect neutro do que sumir com o caco.
        const safeAspect = Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1;
        const visibleWidth = visibleHeight * safeAspect;
        // Escala pelo raio VISTO DE FRENTE (projRadius), não pelo raio da
        // esfera envolvente: numa peça com qualquer alongamento em
        // profundidade a esfera superestima o tamanho e a peça acaba menor
        // que a tela. O fator é alto de propósito — medindo a cobertura real
        // do caco em NDC, 4x deixava os CANTOS de fora (~83% da tela) porque
        // a borda irregular corta o quadro na diagonal; só passando de ~8x a
        // borda sai de cena e a tela fecha em 100%.
        const coverDiameter = Math.max(visibleHeight, visibleWidth) * 14.0;
        entry.camTargetPos = new THREE.Vector3(0, 0, -HERO_FILL_DISTANCE);
        entry.camTargetScale = coverDiameter / (entry.projRadius * 2 || 0.1);

        // Achatamento auto-ajustado: nessa escala a espessura do caco sozinha
        // passaria da câmera (frente da peça em z positivo) e ela apareceria
        // rasgada pelo near plane. Em vez de chutar um fator fixo, derivamos
        // o quanto achatar a partir da espessura real desta peça, com uma
        // folga confortável até o near plane.
        const maxHalfDepth = HERO_FILL_DISTANCE * 0.45;
        const scaledHalfDepth = (entry.depthExtent || 0) * entry.camTargetScale;
        entry.flattenTarget = scaledHalfDepth > maxHalfDepth
            ? maxHalfDepth / scaledHalfDepth
            : 1;

        if (entry.flashPlane) {
            camera.add(entry.flashPlane);
            entry.flashPlane.position.set(0, 0, -HERO_FILL_DISTANCE + 0.05);
            entry.flashPlane.scale.set(visibleWidth * 1.4, visibleHeight * 1.4, 1);
            entry.flashPlane.material.opacity = 0;
            entry.flashPlane.visible = false;
        }
    }

    if (!entry.reparented) return;

    const t = Math.max(0, Math.min(1, (progress - HERO_REPARENT_AT) / (1 - HERO_REPARENT_AT)));
    const te = t * t * (3 - 2 * t);

    const scale = THREE.MathUtils.lerp(entry.camStartScale, entry.camTargetScale, te);
    // Achatamento progressivo na direção do olhar (z local == normal média,
    // alinhada no build): não muda a silhueta, mas impede que a peça gigante
    // fure no near plane.
    mesh.position.lerpVectors(entry.camStartPos, entry.camTargetPos, te);
    mesh.scale.set(scale, scale, scale * THREE.MathUtils.lerp(1, entry.flattenTarget, te));
    mesh.quaternion.slerpQuaternions(entry.camStartQuat, entry.camTargetQuat, te);

    // A lasca segue sendo a peça real — malha, cor de vértice e luz da
    // cena intactas. O branco vem de acender a própria pedra: o emissivo só
    // começa a subir quando ela já está BEM perto (te > 0.68) e satura no
    // ACES. Assim dá pra ver o relevo e o veio do mármore durante ~2/3 do
    // zoom, e a peça só estoura de branco no finzinho.
    const glow = Math.max(0, Math.min(1, (te - 0.68) / 0.28));
    if (entry.material.color && entry.baseColor) {
        entry.material.color.copy(entry.baseColor).lerp(SHATTER_WHITE, glow);
    }
    if (entry.material.emissive) {
        entry.material.emissive.copy(SHATTER_WHITE);
        entry.material.emissiveIntensity = glow * glow * 14;
    }

    // O clarão sobe logo atrás do acendimento da pedra (glow começa em 0.68),
    // preenchendo por trás os vãos do caco no mesmo ritmo em que ele
    // embranquece — branco sobre branco, imperceptível como "chapa". Fecha em
    // te ~0.98: a tela está 100% branca ANTES do fade do conteúdo começar.
    if (entry.flashPlane) {
        const flash = Math.max(0, Math.min(1, (te - 0.72) / 0.26));
        entry.flashPlane.visible = flash > 0;
        entry.flashPlane.material.opacity = flash;
    }
}

// Rampa-platô-rampa: sobe enquanto a estátua se aproxima da camada
// institucional, permanece em 1 durante toda a janela em que o portal de
// updateProfessionalLayer() abre e volta a 0 antes do closing frame, onde o
// mesh original já aparece montado.
function getShatterTransitionProgress() {
    if (!usesFragmentSculpture() || prefersReducedMotion || !dom.professionalSections) return 0;

    const sectionTop = metrics.professionalTop;
    // Guardas contra layout ainda não medido (fontes/carrossel carregando,
    // aba oculta, iframe sem tamanho): com sectionTop pequeno demais a janela
    // da transição cai em cima do topo da página e a estátua aparece já
    // estilhaçada na primeira dobra. `scrollTop <= 0` é a invariante mais
    // forte: esta transição acontece perto da camada institucional, nunca com
    // a página no topo.
    if (!Number.isFinite(sectionTop) || sectionTop <= 0 || sizes.height <= 0) return 0;
    if (scrollTop <= 0) return 0;

    const rampStart = sectionTop - sizes.height * 2.4;
    const plateauStart = sectionTop - sizes.height * 0.15;
    const plateauEnd = sectionTop + sizes.height * 0.5;
    const rampEnd = sectionTop + sizes.height * 1.5;

    if (scrollTop <= rampStart || scrollTop >= rampEnd) return 0;
    if (scrollTop < plateauStart) return (scrollTop - rampStart) / (plateauStart - rampStart);
    if (scrollTop <= plateauEnd) return 1;
    return 1 - (scrollTop - plateauEnd) / (rampEnd - plateauEnd);
}

// --- Transição de imersão da camada institucional ---
function updateProfessionalLayer() {
    if (!dom.professionalSections) return;

    const sectionTop = metrics.professionalTop;
    if (!Number.isFinite(sectionTop)) return;

    if (usesFragmentSculpture()) {
        // Nas rotas com cacos não tem portal: o clip-path fica sempre totalmente aberto e o
        // conteúdo simplesmente aparece por opacidade assim que o caco-herói
        // termina de cobrir a tela (mesmo ponto onde o platô de
        // getShatterTransitionProgress começa) — um fade puro sobre o branco,
        // sem "janela" nenhuma se abrindo.
        if (lastImmersionRadius !== 0) {
            lastImmersionRadius = 0;
            dom.professionalSections.style.setProperty('--immersion-radius', '0px');
        }
        if (lastImmersionInset !== '0.000%') {
            lastImmersionInset = '0.000%';
            dom.professionalSections.style.setProperty('--immersion-inset', '0.000%');
        }

        // O fade PRECISA terminar antes de scrollTop passar de sectionTop: é
        // ali que o #webgl vira visibility:hidden (cinematic-idle) e, por
        // baixo do fade, some o branco do caco-herói — se a opacidade ainda
        // estivesse baixa nesse instante, o conteúdo piscaria escuro contra
        // o preto do body por trás do canvas.
        const fadeStart = sectionTop - sizes.height * 0.15;
        const fadeEnd = sectionTop - sizes.height * 0.03;
        const fadeProgress = prefersReducedMotion
            ? 1
            : Math.max(0, Math.min(1, (scrollTop - fadeStart) / (fadeEnd - fadeStart)));
        const opacityText = fadeProgress.toFixed(3);
        if (opacityText !== lastProfessionalOpacity) {
            lastProfessionalOpacity = opacityText;
            dom.professionalSections.style.opacity = opacityText;
        }
        return;
    }

    const transitionStart = sectionTop - sizes.height;
    const transitionEnd = sectionTop + sizes.height * 0.35;
    const progress = Math.max(0, Math.min(1, (scrollTop - transitionStart) / (transitionEnd - transitionStart)));
    const radius = prefersReducedMotion ? 0 : Math.round(52 * (1 - progress));
    // 85%..100% de largura vira 7.5%..0 de recorte em cada lado.
    const inset = prefersReducedMotion ? 0 : 7.5 * (1 - progress);

    if (radius !== lastImmersionRadius) {
        lastImmersionRadius = radius;
        dom.professionalSections.style.setProperty('--immersion-radius', `${radius}px`);
    }

    const insetText = `${inset.toFixed(3)}%`;
    if (insetText !== lastImmersionInset) {
        lastImmersionInset = insetText;
        dom.professionalSections.style.setProperty('--immersion-inset', insetText);
    }
}

function getClosingProgress() {
    if (!dom.closingStage) return 0;

    const stageTop = metrics.closingTop;
    const stageHeight = metrics.closingHeight;
    if (!Number.isFinite(stageTop)) return 0;

    const transitionStart = stageTop - sizes.height;
    // O zoom termina antes do último pixel de scroll: o trecho restante é a pausa
    // em que o slogan aparece centralizado.
    const transitionEnd = transitionStart + Math.max(1, stageHeight * 0.72);

    return Math.max(0, Math.min(1, (scrollTop - transitionStart) / (transitionEnd - transitionStart)));
}

// --- Управление анимацией декоративных кружков на сетке ---
function updateGridDots(scroll) {
    if (prefersReducedMotion) return;

    dom.gridDots.forEach((dot, i) => {
        // Уникальная стартовая координата для каждого кружка (от 10% до 90% высоты экрана)
        const startY = (i * 17) % 80 + 10;
        
        // Уникальный коэффициент скорости и направления скролла
        let speed = 90 + (i * 55) % 180; // Расстояние пролета в %
        if (i % 2 === 0) speed = -speed; // Половина кружков движется вверх, половина - вниз!
        
        // Расчет текущей Y координаты с плавным бесконечным зацикливанием
        let y = startY + scroll * speed;
        y = ((y % 100) + 100) % 100;
        
        dot.style.top = `${y}%`;
    });
}

// --- Progresso "stories": scaleY em vez de height (composicao pura) ---
const lastFillScale = [null, null, null, null];

function updateSlides(scroll) {
    dom.fills.forEach((fill, index) => {
        if (!fill) return;

        const progress = Math.max(0, Math.min(1, scroll * 4 - index));
        const scaleText = progress.toFixed(4);
        if (scaleText === lastFillScale[index]) return;

        lastFillScale[index] = scaleText;
        fill.style.transform = `scaleY(${scaleText})`;
    });
}

// --- Aposentadoria da camada cinematografica ---------------------------
function setupRenderGate() {
    const targets = [dom.cinematicTrack, dom.closingStage].filter(Boolean);

    if (typeof IntersectionObserver === 'undefined' || !targets.length) return;

    const state = new Map(targets.map((target) => [target, true]));
    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => state.set(entry.target, entry.isIntersecting));
        cinematicOnScreen = [...state.values()].some(Boolean);
        document.body.classList.toggle('cinematic-idle', !cinematicOnScreen);
    }, { threshold: 0 });

    targets.forEach((target) => observer.observe(target));
}

// --- Ativacao dos slides por IntersectionObserver nos beats -------------
// As janelas de scroll hardcoded deixavam 48% do trilho sem slide ativo e
// tremiam na borda, reiniciando a animacao de 0.8s por letra. O rootMargin
// de -40%/-40% reduz o root a faixa central da viewport e da a histerese.
function setupBeatObserver() {
    const beats = [1, 2, 3, 4].map((index) => document.getElementById(`beat-${index}`));

    if (typeof IntersectionObserver === 'undefined' || !beats[0]) {
        if (usesFragmentSculpture() && !introSequenceReady) {
            introPendingSlideStates[0] = true;
        } else {
            dom.slides[0]?.classList.add('active');
        }
        return;
    }

    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            const index = beats.indexOf(entry.target);
            if (index < 0) return;

            if (usesFragmentSculpture() && !introSequenceReady) {
                introPendingSlideStates[index] = entry.isIntersecting;
                if (index === 1) introPendingSlide2ImageActive = entry.isIntersecting;
                return;
            }

            dom.slides[index]?.classList.toggle('active', entry.isIntersecting);
            if (index === 1 && dom.slide2Image) {
                dom.slide2Image.classList.toggle('active', entry.isIntersecting);
                if (isRouteFive() || isRouteSix() || isRouteSeven()) {
                    dom.slide2Image.tabIndex = entry.isIntersecting ? 0 : -1;
                    if (!entry.isIntersecting) setWarmImageHover(false);
                }
            }
        });
    }, { rootMargin: '-40% 0px -40% 0px', threshold: 0 });

    beats.forEach((beat) => beat && observer.observe(beat));
}

// --- Создание интерактивного фонового шейдера с бронзовыми жидкими блобами ---
function createBackgroundShader() {
    const palette = isRouteSeven()
        ? {
            c0Shadow: 'vec3(0.001, 0.004, 0.012)', c0Wave1: 'vec3(0.008, 0.032, 0.062)',
            c0Wave2: 'vec3(0.003, 0.014, 0.030)', c0Crest: 'vec3(0.10, 0.34, 0.54)',
            c1Shadow: 'vec3(0.002, 0.010, 0.024)', c1Wave1: 'vec3(0.012, 0.085, 0.16)',
            c1Wave2: 'vec3(0.005, 0.038, 0.080)', c1Crest: 'vec3(0.20, 0.68, 0.92)'
        }
        : isRouteSix()
        ? {
            c0Shadow: 'vec3(0.001, 0.004, 0.007)', c0Wave1: 'vec3(0.012, 0.04, 0.06)',
            c0Wave2: 'vec3(0.004, 0.018, 0.028)', c0Crest: 'vec3(0.12, 0.28, 0.36)',
            c1Shadow: 'vec3(0.002, 0.008, 0.016)', c1Wave1: 'vec3(0.015, 0.065, 0.12)',
            c1Wave2: 'vec3(0.006, 0.028, 0.055)', c1Crest: 'vec3(0.16, 0.55, 0.78)'
        }
        : isRouteFive()
        ? {
            c0Shadow: 'vec3(0.002)',
            c0Wave1: 'vec3(0.022)',
            c0Wave2: 'vec3(0.008)',
            c0Crest: 'vec3(0.22)',
            c1Shadow: 'vec3(0.004)',
            c1Wave1: 'vec3(0.048)',
            c1Wave2: 'vec3(0.015)',
            c1Crest: 'vec3(0.34)'
        }
        : isRouteFour()
        ? {
            c0Shadow: 'vec3(0.0015, 0.0015, 0.0015)',
            c0Wave1: 'vec3(0.055, 0.055, 0.055)',
            c0Wave2: 'vec3(0.018, 0.018, 0.018)',
            c0Crest: 'vec3(0.62, 0.62, 0.62)',
            c1Shadow: 'vec3(0.008, 0.008, 0.008)',
            c1Wave1: 'vec3(0.14, 0.14, 0.14)',
            c1Wave2: 'vec3(0.062, 0.062, 0.062)',
            c1Crest: 'vec3(0.92, 0.92, 0.92)'
        }
        : isRouteTwo()
        ? {
            c0Shadow: 'vec3(0.0080, 0.0010, 0.0030)',
            c0Wave1: 'vec3(0.12, 0.006, 0.025)',
            c0Wave2: 'vec3(0.04, 0.002, 0.012)',
            c0Crest: 'vec3(0.75, 0.28, 0.06)',
            c1Shadow: 'vec3(0.03, 0.001, 0.006)',
            c1Wave1: 'vec3(0.28, 0.018, 0.045)',
            c1Wave2: 'vec3(0.1, 0.004, 0.02)',
            c1Crest: 'vec3(0.95, 0.45, 0.1)'
        }
        : {
            c0Shadow: 'vec3(0.0010, 0.0020, 0.0060)',
            c0Wave1: 'vec3(0.012, 0.030, 0.075)',
            c0Wave2: 'vec3(0.006, 0.016, 0.042)',
            c0Crest: 'vec3(0.48, 0.34, 0.15)',
            c1Shadow: 'vec3(0.0080, 0.0010, 0.0020)',
            c1Wave1: 'vec3(0.085, 0.012, 0.022)',
            c1Wave2: 'vec3(0.038, 0.004, 0.010)',
            c1Crest: 'vec3(0.52, 0.28, 0.10)'
        };

    const vertexShader = `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `;

    const fragmentShader = `
        varying vec2 vUv;
        uniform float uTime;
        uniform vec2 uResolution;
        uniform vec2 uMouse;
        uniform float uScroll;
        uniform float uHologramMix;

        // 3D Noise function for organic warping (high performance hash-based noise)
        float hash(float n) { return fract(sin(n) * 43758.5453123); }
        float noise(in vec3 x) {
            vec3 p = floor(x);
            vec3 f = fract(x);
            f = f*f*(3.0-2.0*f);
            float n = p.x + p.y*57.0 + 113.0*p.z;
            return mix(mix(mix(hash(n+  0.0), hash(n+  1.0), f.x),
                           mix(hash(n+ 57.0), hash(n+ 58.0), f.x), f.y),
                       mix(mix(hash(n+113.0), hash(n+114.0), f.x),
                           mix(hash(n+170.0), hash(n+171.0), f.x), f.y), f.z);
        }

        void main() {
            // Normalize UV coordinates
            vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution.xy) / uResolution.y;
            float aspect = uResolution.x / uResolution.y;
            
            float time = uTime * 0.08; // Extremely slow, calm breathing speed
            float scroll = uScroll;
            
            // --- 1. Constant Wave Parameters (Perfect Scroll Stability) ---
            // Keep frequencies and angles constant to prevent compressing/speeding waves on scroll
            float angle1 = 0.6;
            float angle2 = -0.7;
            float angle3 = 1.2;
            
            float freq1 = 2.4;  // Higher frequency = significantly more lines on screen
            float freq2 = 3.2;
            float freq3 = 4.0;
            
            // --- 2. Coordinates Distortion (Smooth Rounded Arcs & Scroll Deformation) ---
            vec2 warpedUv = uv;
            
            // Scroll directly drives the deformation of the wave shapes!
            // As you scroll, the phase of the distortion shifts, smoothly bending the rounded lines.
            float scrollDeform = scroll * 5.0; // 5 radians of smooth sweeping deformation
            
            // Large scale, perfectly smooth sine-wave distortions for clean, even, rounded arcs
            warpedUv.x += sin(uv.y * 2.5 + time * 0.2 + scrollDeform) * 0.35;
            warpedUv.y += cos(uv.x * 2.5 - time * 0.15 - scrollDeform * 0.8) * 0.35;
            
            // Secondary clean curve to create elegant, topographical intersections
            warpedUv.x += sin(uv.y * 1.2 - time * 0.1 - scrollDeform * 1.5) * 0.25;
            warpedUv.y += cos(uv.x * 1.2 + time * 0.18 + scrollDeform * 1.2) * 0.25;
            
            // Soft global sliding shift based on scroll parallax and mouse movement
            // Keep drift multipliers tiny so scroll motion remains extremely gentle
            vec2 scrollDrift = vec2(scroll * 0.04, -scroll * 0.02);
            vec2 mouseShift = vec2(uMouse.x * aspect * 0.05, uMouse.y * 0.05);
            warpedUv += scrollDrift + mouseShift;
            
            // --- 3. Layered Wave Computations ---
            // Wave directions
            vec2 dir1 = vec2(cos(angle1), sin(angle1));
            vec2 dir2 = vec2(cos(angle2), sin(angle2));
            vec2 dir3 = vec2(cos(angle3), sin(angle3));
            
            // Layered sine wave calculations with self-warping
            float w1 = sin(dot(warpedUv, dir1) * freq1 + time * 1.0);
            float w2 = cos(dot(warpedUv, dir2) * freq2 - time * 1.4 + w1 * 0.4);
            float w3 = sin(dot(warpedUv, dir3) * freq3 + time * 1.8 + w2 * 0.5);
            
            // Combine layers into a seamless wave scalar field in [-1.0, 1.0]
            float waveField = w1 * 0.50 + w2 * 0.35 + w3 * 0.15;
            
            // --- 4. Crisp Metallic Lustre ---
            // Wide satin sheen (gives defined body to the folds without haze)
            float wideSheen = pow(max(0.0, 1.0 - abs(waveField - 0.1)), 2.5);
            
            // Crisp, thicker specular reflection (defined metallic shine, ensuring thickness with more lines)
            float crispSpecular = pow(max(0.0, 1.0 - abs(waveField - 0.15)), 8.0);
            
            // Highlight blend: crisp, defined glowing folds
            float crest = wideSheen * 0.5 + crispSpecular * 0.9;
            
            // --- 5. Scroll-Driven Color Palettes: Navy to Burgundy ---
            // Paleta inicial da variação atual.
            vec3 c0_shadow = ${palette.c0Shadow};
            vec3 c0_wave1  = ${palette.c0Wave1};
            vec3 c0_wave2  = ${palette.c0Wave2};
            vec3 c0_crest  = ${palette.c0Crest};
            
            // Paleta final da variação atual.
            vec3 c1_shadow = ${palette.c1Shadow};
            vec3 c1_wave1  = ${palette.c1Wave1};
            vec3 c1_wave2  = ${palette.c1Wave2};
            vec3 c1_crest  = ${palette.c1Crest};
            
            // Interpolate colors smoothly based on scroll progress
            float t = smoothstep(0.0, 1.0, scroll);
            vec3 colShadow = mix(c0_shadow, c1_shadow, t);
            vec3 colWave1  = mix(c0_wave1, c1_wave1, t);
            vec3 colWave2  = mix(c0_wave2, c1_wave2, t);
            vec3 colCrest  = mix(c0_crest, c1_crest, t);
            
            // --- 6. Final Composition ---
            // Blend wave details and wave bodies with deep shadow background
            vec3 color = colShadow;
            color = mix(color, colWave2, smoothstep(-0.6, 0.2, waveField));
            color = mix(color, colWave1, smoothstep(0.0, 0.8, waveField));
            
            // Add the soft satinated crest highlights with rich metallic multiplier
            color += colCrest * crest * 1.4;
            
            // Apply a gentle vignette to match cinematic design
            float vignette = 1.0 - dot(uv, uv) * 0.12;
            color *= vignette;
            ${isRouteSeven() ? `
            // Liquid glass hover: cold refraction in the atmosphere, never copper.
            vec3 glassAtmosphere = vec3(0.002, 0.008, 0.020) + color * vec3(0.10, 0.38, 0.72);
            color = mix(color, glassAtmosphere, uHologramMix * 0.78);
            ` : isRouteSix() ? `
            vec3 crystalAtmosphere = vec3(0.004, 0.018, 0.028) + color * vec3(0.15, 0.42, 0.62);
            color = mix(color, crystalAtmosphere, uHologramMix * 0.72);
            ` : isRouteFive() ? `
            // Whole scene shifts to dark copper while the hollow statue glows.
            vec3 bronzeAtmosphere = vec3(0.016, 0.004, 0.001)
                + color * vec3(0.52, 0.21, 0.065);
            color = mix(color, bronzeAtmosphere, uHologramMix);
            ` : ''}
            
            gl_FragColor = vec4(color, 1.0);
        }
    `;

    bgMaterial = new THREE.ShaderMaterial({
        vertexShader: vertexShader,
        fragmentShader: fragmentShader,
        uniforms: shaderUniforms,
        depthWrite: false,
        depthTest: false
    });

    const bgGeometry = new THREE.PlaneGeometry(30, 30);
    const bgMesh = new THREE.Mesh(bgGeometry, bgMaterial);
    
    // Позиционируем в локальном пространстве камеры (z = -8.0 для достаточного удаления)
    bgMesh.position.set(0.0, 0.0, -8.0);
    
    // Принудительно выводим на самый задний план рендеринга
    bgMesh.renderOrder = -10;
    
    camera.add(bgMesh);
}


// Запуск инициализации при загрузке страницы
window.addEventListener('DOMContentLoaded', () => {
    init();
});

// Обеспечиваем принудительную перезагрузку страницы при любых изменениях в коде для сброса кэша и OrbitControls
if (import.meta.hot) {
    import.meta.hot.accept(() => {
        window.location.reload();
    });
}
