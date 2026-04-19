import {
    HandLandmarker,
    ImageSegmenter,
    FilesetResolver
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0";

const video = document.getElementById("webcam");
const canvasElement = document.getElementById("output_canvas");
const canvasCtx = canvasElement.getContext("2d");
const balloonCanvas = document.createElement("canvas"); // Internal buffer
const bCtx = balloonCanvas.getContext("2d");
const fingerCountLabel = document.getElementById("finger-count");
const startBtn = document.getElementById("start-btn");
const statusText = document.getElementById("status");
const loadingOverlay = document.getElementById("loading-overlay");

// Offscreen canvases for performance
const offscreenCanvas = document.createElement("canvas");
const offscreenCtx = offscreenCanvas.getContext("2d");
const tempMaskCanvas = document.createElement("canvas");
const tempMaskCtx = tempMaskCanvas.getContext("2d");

let handLandmarker = undefined;
let imageSegmenter = undefined;
let webcamRunning = false;
let lastVideoTime = -1;
let results = undefined;
let segmentationMask = undefined;
let fingerCount = 0;
let maskImageData = null; // Reusable ImageData object

// Balloon Logic
const balloons = [];
const balloonSvgString = `
<svg width="200" height="280" viewBox="0 0 200 280" xmlns="http://www.w3.org/2000/svg">
  <path d="M100 200 Q90 230 110 260 T100 280" stroke="#888" stroke-width="2" fill="none" />
  <ellipse cx="100" cy="110" rx="70" ry="85" fill="COLOR" />
  <ellipse cx="100" cy="110" rx="70" ry="85" fill="rgba(255,255,255,0.3)" />
  <path d="M90 195 L110 195 L100 205 Z" fill="COLOR" />
</svg>`;

const pastelColors = ['#FFB7B2', '#B2E2F2', '#B2F2BB', '#F2E2B2', '#D9B2F2', '#F2B2D9'];

class Balloon {
    constructor() {
        this.reset();
        this.scale = 0;
        this.targetScale = 0.6 + Math.random() * 0.4;
        this.popping = false;
        this.popProgress = 0;
        this.opacity = 0.8 + Math.random() * 0.2;
        this.color = pastelColors[Math.floor(Math.random() * pastelColors.length)];
        
        this.img = new Image();
        const svg = balloonSvgString.replace(/COLOR/g, this.color);
        const blob = new Blob([svg], {type: 'image/svg+xml'});
        this.img.src = URL.createObjectURL(blob);
    }

    reset() {
        this.x = Math.random() * (balloonCanvas.width - 200) + 100;
        this.y = Math.random() * (balloonCanvas.height - 200) + 100;
        this.amplitude = 15 + Math.random() * 25;
        this.frequency = 0.01 + Math.random() * 0.015;
        this.phase = Math.random() * Math.PI * 2;
        this.baseY = this.y;
        this.rotation = (Math.random() - 0.5) * 0.2;
    }

    update() {
        if (this.popping) {
            this.popProgress += 0.2;
            if (this.popProgress >= 1) return false;
            return true;
        }

        if (this.scale < this.targetScale) {
            this.scale += 0.03;
        }

        this.phase += this.frequency;
        this.y = this.baseY + Math.sin(this.phase) * this.amplitude;
        return true;
    }

    draw(ctx) {
        if (!this.img.complete) return;
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);
        ctx.globalAlpha = this.opacity;
        
        const w = 200;
        const h = 280;
        
        if (this.popping) {
            const s = this.scale * (1 + this.popProgress);
            ctx.globalAlpha = (1 - this.popProgress) * this.opacity;
            ctx.scale(s, s);
            ctx.drawImage(this.img, -w/6, -h/6, w/3, h/3); // Adjusted for larger scale
        } else {
            ctx.scale(this.scale, this.scale);
            ctx.drawImage(this.img, -w/6, -h/6, w/3, h/3);
        }
        
        ctx.restore();
    }

    pop() {
        this.popping = true;
    }
}

// Initialize AI Models
const initializeModels = async () => {
    try {
        const vision = await FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm"
        );
        
        // Load Landmarker
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
                delegate: "GPU"
            },
            runningMode: "VIDEO",
            numHands: 2
        });

        // Load Segmenter
        imageSegmenter = await ImageSegmenter.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: `https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite`,
                delegate: "GPU"
            },
            runningMode: "VIDEO"
        });
        
        loadingOverlay.style.opacity = "0";
        setTimeout(() => loadingOverlay.style.display = "none", 500);
        
        statusText.innerText = "Sistem ve derinlik modelleri hazır! Başlat butonuna bas.";
        startBtn.classList.remove("disabled");
        startBtn.addEventListener("click", enableCam);
    } catch (error) {
        console.error("Model loading failed:", error);
        statusText.innerText = "Hata! Modeller yüklenemedi.";
    }
};

initializeModels();

function enableCam() {
    if (!handLandmarker || !imageSegmenter) return;

    if (webcamRunning === true) {
        webcamRunning = false;
        startBtn.innerText = "BAŞLAT";
        // Stop the stream
        const stream = video.srcObject;
        if (stream) {
            const tracks = stream.getTracks();
            tracks.forEach(track => track.stop());
            video.srcObject = null;
        }
        statusText.innerText = "Kamera durduruldu.";
    } else {
        webcamRunning = true;
        startBtn.innerText = "DURDUR";
        statusText.innerText = "Kamera ve derinlik sensörü açılıyor...";

        const constraints = {
            video: {
                facingMode: "user"
            }
        };

        navigator.mediaDevices.getUserMedia(constraints)
            .then((stream) => {
                video.srcObject = stream;
                video.onloadedmetadata = () => {
                    video.play();
                    statusText.innerText = "Hepsi hazır! Balonlar senin arkanda uçacak.";
                };
                video.addEventListener("loadeddata", predictWebcam);
            })
            .catch((err) => {
                console.error("Kamera erişim hatası:", err);
                webcamRunning = false;
                startBtn.innerText = "BAŞLAT";
                statusText.innerText = "Kameraya ulaşılamadı.";
            });
    }
}

function predictWebcam() {
    if (!webcamRunning) return;

    const width = video.videoWidth;
    const height = video.videoHeight;

    // Only resize if needed to avoid context reset flickering
    if (canvasElement.width !== width || canvasElement.height !== height) {
        canvasElement.width = width;
        canvasElement.height = height;
        balloonCanvas.width = width;
        balloonCanvas.height = height;
        offscreenCanvas.width = width;
        offscreenCanvas.height = height;
        tempMaskCanvas.width = width;
        tempMaskCanvas.height = height;
    }

    if (lastVideoTime !== video.currentTime) {
        lastVideoTime = video.currentTime;
        const startTime = performance.now();
        results = handLandmarker.detectForVideo(video, startTime);
        
        imageSegmenter.segmentForVideo(video, startTime, (result) => {
            segmentationMask = result.confidenceMasks[0];
        });
    }

    // --- RENDERING PIPELINE ---
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, width, height);

    // Initial Mirroring for Background and Balloons
    canvasCtx.translate(width, 0);
    canvasCtx.scale(-1, 1);
    
    // 1. Draw Video (Background)
    canvasCtx.drawImage(video, 0, 0, width, height);
    
    // 2. Draw Balloons (Middle Layer)
    animateBalloons();
    canvasCtx.drawImage(balloonCanvas, 0, 0, width, height);

    // 3. Draw Person (Foreground)
    if (segmentationMask) {
        offscreenCtx.clearRect(0, 0, width, height);
        offscreenCtx.save();
        offscreenCtx.translate(width, 0);
        offscreenCtx.scale(-1, 1);
        offscreenCtx.drawImage(video, 0, 0, width, height);
        offscreenCtx.restore();

        const maskData = segmentationMask.getAsUint8Array();
        if (!maskImageData || maskImageData.width !== width || maskImageData.height !== height) {
            maskImageData = tempMaskCtx.createImageData(width, height);
        }
        
        for (let i = 0; i < maskData.length; i++) {
            maskImageData.data[i * 4] = 0;
            maskImageData.data[i * 4 + 1] = 0;
            maskImageData.data[i * 4 + 2] = 0;
            maskImageData.data[i * 4 + 3] = maskData[i];
        }
        tempMaskCtx.putImageData(maskImageData, 0, 0);
        
        offscreenCtx.globalCompositeOperation = 'destination-in';
        offscreenCtx.drawImage(tempMaskCanvas, 0, 0);
        
        // Return to identity to draw the already-mirrored person correctly
        canvasCtx.restore(); 
        canvasCtx.drawImage(offscreenCanvas, 0, 0);
        canvasCtx.save(); 
        
        // Re-mirror for hand mesh
        canvasCtx.translate(width, 0);
        canvasCtx.scale(-1, 1);
    }

    // 4. Draw Hand Overlay (LANDMARKS)
    if (results && results.landmarks) {
        let currentTotalFingers = 0;
        for (let i = 0; i < results.landmarks.length; i++) {
            const landmarks = results.landmarks[i];
            const handedness = results.handednesses[i][0].label;
            currentTotalFingers += countFingers(landmarks, handedness);
            drawHandOverlay(landmarks);
        }
        updateFingerCount(currentTotalFingers);
    } else {
        updateFingerCount(0);
    }

    canvasCtx.restore();

    if (webcamRunning) {
        window.requestAnimationFrame(predictWebcam);
    }
}

function countFingers(landmarks, handedness) {
    let count = 0;
    
    // Regular fingers: Check if tip (8,12,16,20) is above the PIP joint (6,10,14,18)
    const threshold = 0.02;
    if (landmarks[8].y < landmarks[6].y - threshold) count++;
    if (landmarks[12].y < landmarks[10].y - threshold) count++;
    if (landmarks[16].y < landmarks[14].y - threshold) count++;
    if (landmarks[20].y < landmarks[18].y - threshold) count++;
    
    // Improved Distance-Based Thumb Logic (more robust):
    // Thumb is open if its tip (4) is further from the pinky base (17) 
    // than the thumb's IP joint (3) is from the pinky base.
    const dist = (p1, p2) => Math.sqrt((p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2);
    
    const tipToPinky = dist(landmarks[4], landmarks[17]);
    const jointToPinky = dist(landmarks[3], landmarks[17]);
    
    if (tipToPinky > jointToPinky + threshold) {
        count++;
    }
    
    return count;
}

let countSamples = [];
const SAMPLE_SIZE = 5;

function updateFingerCount(count) {
    // Smoothing buffer
    countSamples.push(count);
    if (countSamples.length > SAMPLE_SIZE) countSamples.shift();
    
    // Use median or mode to find the most likely count
    const sorted = [...countSamples].sort((a, b) => a - b);
    const stableCount = sorted[Math.floor(sorted.length / 2)];

    if (stableCount !== fingerCount) {
        // Adjust balloon count
        if (stableCount > fingerCount) {
            for (let i = 0; i < (stableCount - fingerCount); i++) {
                balloons.push(new Balloon());
            }
        } else if (stableCount < fingerCount) {
            const toPop = fingerCount - stableCount;
            for (let i = 0; i < toPop; i++) {
                const active = balloons.filter(b => !b.popping);
                if (active.length > 0) {
                    active[Math.floor(Math.random() * active.length)].pop();
                }
            }
        }
        
        fingerCount = stableCount;
        fingerCountLabel.innerText = fingerCount;
    }
}

function animateBalloons() {
    bCtx.clearRect(0, 0, balloonCanvas.width, balloonCanvas.height);
    
    for (let i = balloons.length - 1; i >= 0; i--) {
        const balloon = balloons[i];
        const alive = balloon.update();
        if (!alive) {
            balloons.splice(i, 1);
        } else {
            balloon.draw(bCtx);
        }
    }
}

function drawHandOverlay(landmarks) {
    canvasCtx.fillStyle = "rgba(255, 183, 178, 0.4)";
    canvasCtx.strokeStyle = "rgba(178, 226, 242, 0.4)";
    canvasCtx.lineWidth = 1;

    // Draw joints
    for (const landmark of landmarks) {
        canvasCtx.beginPath();
        canvasCtx.arc(landmark.x * canvasElement.width, landmark.y * canvasElement.height, 2, 0, 2 * Math.PI);
        canvasCtx.fill();
    }
}
