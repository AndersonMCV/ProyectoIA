const videoElement = document.getElementsByClassName('input_video')[0];
const canvasElement = document.getElementsByClassName('output_canvas')[0];
const canvasCtx = canvasElement.getContext('2d');
const gestureOutput = document.getElementById('gesture-output');
const actionOutput = document.getElementById('action-output');
const metricsOutput = document.getElementById('metrics-output');
const chordOutput = document.getElementById('chord-output');

// Almacenar landmarks anteriores por mano para calcular precisión
const previousLandmarks = { left: null, right: null };

const hands = new Hands({locateFile: (file) => {
    return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
}});
hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7
});
hands.onResults(onResults);

const camera = new Camera(videoElement, {
    onFrame: async () => {
        await hands.send({image: videoElement});
    },
    width: 640,
    height: 480
});

// Espejado: video como espejo, canvas sin espejar (landmarks correctos)
videoElement.style.transform = 'scaleX(1)';
canvasElement.style.transform = 'scaleX(-1)';

camera.start();

// ─── Detección de dedos levantados ───
function detectFingersUp(landmarks, handedness) {
    const isRightHand = handedness === 'Right';
    const thumbUp = isRightHand 
        ? landmarks[4].x < landmarks[3].x 
        : landmarks[4].x > landmarks[3].x;

    return {
        thumb: thumbUp,
        index: landmarks[8].y < landmarks[6].y,
        middle: landmarks[12].y < landmarks[10].y,
        ring: landmarks[16].y < landmarks[14].y,
        pinky: landmarks[20].y < landmarks[18].y
    };
}

// ─── Clasificación de gestos ───
function classifyGesture(fingersUp, handedness) {
    const prefix = handedness === 'Right' ? 'Derecha: ' : 'Izquierda: ';

    if (fingersUp.thumb && !fingersUp.index && !fingersUp.middle && !fingersUp.ring && !fingersUp.pinky) {
        return `${prefix}Solo pulgar`, 'Do - Mantener';
    }
    if (!fingersUp.thumb && fingersUp.index && !fingersUp.middle && !fingersUp.ring && !fingersUp.pinky) {
        return `${prefix}Solo índice`, 'Re - Izquierda';
    }
    if (!fingersUp.thumb && fingersUp.index && fingersUp.middle && !fingersUp.ring && !fingersUp.pinky) {
        return `${prefix}Índice + medio`, 'Mi - Acelerar';
    }
    if (!fingersUp.thumb && fingersUp.index && fingersUp.middle && fingersUp.ring && !fingersUp.pinky) {
        return `${prefix}Índice + medio + anular`, 'Fa - Pausar';
    }
    if (!fingersUp.thumb && fingersUp.index && fingersUp.middle && fingersUp.ring && fingersUp.pinky) {
        return `${prefix}Índice + medio + anular + meñique`, 'Sol - Saltar';
    }
    if (fingersUp.thumb && fingersUp.index && !fingersUp.middle && !fingersUp.ring && !fingersUp.pinky) {
        return `${prefix}Pulgar + índice`, 'La - Girar';
    }
    if (fingersUp.thumb && fingersUp.index && fingersUp.middle && !fingersUp.ring && !fingersUp.pinky) {
        return `${prefix}Pulgar + índice + medio`, 'Si - Reiniciar';
    }
    if (!fingersUp.thumb && !fingersUp.index && !fingersUp.middle && !fingersUp.ring && !fingersUp.pinky) {
        return `${prefix}Puño cerrado`, 'Detener';
    }
    if (fingersUp.thumb && fingersUp.index && fingersUp.middle && fingersUp.ring && fingersUp.pinky) {
        return `${prefix}Mano abierta`, 'Iniciar';
    }
    if (fingersUp.thumb && !fingersUp.index && fingersUp.middle && !fingersUp.ring && !fingersUp.pinky) {
        return `${prefix}Pulgar + medio`, 'Modo cambio';
    }

    return `${prefix}Ninguno`, 'Ninguna acción';
}

// ─── Cálculo de precisión ───
function calculatePrecision(landmarks, handKey) {
    let precision = 100;
    const prev = previousLandmarks[handKey];
    if (prev) {
        let variance = 0;
        for (let i = 0; i < landmarks.length; i++) {
            variance += Math.abs(landmarks[i].x - prev[i].x) + Math.abs(landmarks[i].y - prev[i].y);
        }
        variance /= landmarks.length;
        precision = Math.max(0, 100 - variance * 1000).toFixed(1);
    }
    previousLandmarks[handKey] = [...landmarks];
    return precision;
}

// ─── Sonido ───
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playNote(frequency, duration = 0.5) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.6, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
}

const noteFrequencies = {
    'C3': 130.81, 'D3': 146.83, 'E3': 164.81, 'F3': 174.61, 'G3': 196.00, 'A3': 220.00, 'B3': 246.94,
    'C4': 261.63, 'D4': 293.66, 'E4': 329.63, 'F4': 349.23, 'G4': 392.00, 'A4': 440.00, 'B4': 493.88,
    'C5': 523.25, 'D5': 587.33, 'E5': 659.25, 'F5': 698.46, 'G5': 783.99, 'A5': 880.00, 'B5': 987.77,
    'C6': 1046.50
};

// ─── Piano ───
const piano = document.getElementById('piano-overlay');
const notes = [
    { note: 'C3', key: 'Do3' },
    { note: 'D3', key: 'Re3' },
    { note: 'E3', key: 'Mi3' },
    { note: 'F3', key: 'Fa3' },
    { note: 'G3', key: 'Sol3' },
    { note: 'A3', key: 'La3' },
    { note: 'B3', key: 'Si3' },
    { note: 'C4', key: 'Do' },
    { note: 'D4', key: 'Re' },
    { note: 'E4', key: 'Mi' },
    { note: 'F4', key: 'Fa' },
    { note: 'G4', key: 'Sol' },
    { note: 'A4', key: 'La' },
    { note: 'B4', key: 'Si' },
    { note: 'C5', key: 'Do5' },
    { note: 'D5', key: 'Re5' },
    { note: 'E5', key: 'Mi5' },
    { note: 'F5', key: 'Fa5' },
    { note: 'G5', key: 'Sol5' },
    { note: 'A5', key: 'La5' },
    { note: 'B5', key: 'Si5' },
    { note: 'C6', key: 'Do6' }
];

const gestureToNote = {
    'Solo pulgar': 0,  // C3
    'Solo índice': 1,  // D3
    'Índice + medio': 2, // E3
    'Índice + medio + anular': 3, // F3
    'Índice + medio + anular + meñique': 4, // G3
    'Pulgar + índice': 5, // A3
    'Pulgar + índice + medio': 6, // B3
    'Mano abierta': 7, // C4
    'Puño cerrado': 8, // D4
    'Pulgar + medio': 9, // E4
    'Solo pulgar + índice': 10, // F4
    'Mano abierta + pulgar': 11 // G4
    // Puedes agregar más gestos o usar ambas manos para notas más altas
};

function createPiano() {
    notes.forEach((item, index) => {
        const key = document.createElement('div');
        key.classList.add('white-key');
        key.dataset.note = item.note;
        key.innerHTML = `<span>${item.key}</span>`;
        
        // Teclas negras para notas sostenidas
        if (index < notes.length - 1 && ![1,3,5,6,8,10,12,13,15,17,19].includes(index % 12)) {
            const black = document.createElement('div');
            black.classList.add('black-key');
            key.appendChild(black);
        }

        piano.appendChild(key);
    });
}

function activateKey(noteName) {
    const key = document.querySelector(`.white-key[data-note="${noteName}"]`);
    if (key) {
        key.classList.add('active');
        setTimeout(() => key.classList.remove('active'), 300);
        const freq = noteFrequencies[noteName];
        if (freq) playNote(freq, 0.5);
    }
}

// ─── Detección de acordes ───
const chordTypes = {
    '': [0, 4, 7],      // Mayor
    'm': [0, 3, 7],     // Menor
    'dim': [0, 3, 6],   // Disminuido
    '7': [0, 4, 7, 10], // Séptima dominante
    'm7': [0, 3, 7, 10] // Menor séptima
};

function getChordName(notes) {
    if (notes.length < 3) return 'Ninguno';
    notes.sort((a, b) => a - b);
    const root = notes[0];
    const intervals = notes.map(n => (n - root + 12) % 12);
    for (const [type, pattern] of Object.entries(chordTypes)) {
        if (pattern.every(p => intervals.includes(p))) {
            return `${notes[root % 8]}${type}`;
        }
    }
    return 'Desconocido';
}

// ─── Procesamiento principal ───
function onResults(results) {
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    canvasCtx.drawImage(results.image, 0, 0, canvasElement.width, canvasElement.height);

    let outputText = '';
    let actionText = '';
    let metricsText = '';
    let currentNotes = [];

    if (results.multiHandLandmarks && results.multiHandedness) {
        for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const landmarks = results.multiHandLandmarks[i];
            const handedness = results.multiHandedness[i].label;

            drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, 
                {color: handedness === 'Right' ? '#00FF00' : '#FF00FF', lineWidth: 5});
            drawLandmarks(canvasCtx, landmarks, 
                {color: handedness === 'Right' ? '#00FF00' : '#FF00FF', lineWidth: 2});

            const fingersUp = detectFingersUp(landmarks, handedness);
            const [gesture, action] = classifyGesture(fingersUp, handedness);

            const confidence = (results.multiHandedness[i].score * 100).toFixed(1);
            const precision = calculatePrecision(landmarks, handedness === 'Right' ? 'right' : 'left');

            outputText += `${gesture}<br>`;
            actionText += `${action}<br>`;
            metricsText += `Mano ${handedness}: Confianza ${confidence}% | Precisión ${precision}%<br>`;

            const cleanGesture = gesture.replace('Derecha: ', '').replace('Izquierda: ', '');
            const noteIndex = gestureToNote[cleanGesture];
            if (noteIndex !== undefined) {
                const octaveOffset = handedness === 'Right' ? 7 : 0;
                const noteName = notes[noteIndex].note.replace(/\d/, d => Number(d) + octaveOffset);
                currentNotes.push(noteIndex + octaveOffset);
                activateKey(noteName);
            }
        }

        // Detección de acorde
        if (currentNotes.length >= 2) {
            chordOutput.textContent = getChordName(currentNotes);
        } else {
            chordOutput.textContent = 'Ninguno';
        }
    } else {
        outputText = 'Ninguna mano detectada';
        actionText = 'Ninguna acción';
        metricsText = 'Métricas: —';
        chordOutput.textContent = 'Ninguno';
    }

    gestureOutput.innerHTML = outputText || 'Ninguna mano detectada';
    actionOutput.textContent = actionText || 'Ninguna acción';
    metricsOutput.innerHTML = metricsText || 'Métricas: —';

    canvasCtx.restore();
}

// Inicializar piano
createPiano();