import * as THREE from "three";

type Draw = (context: CanvasRenderingContext2D, width: number, height: number) => void;

function picture(width: number, height: number, draw: Draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Scratches off some of what was painted, the same way every time. */
function wear(context: CanvasRenderingContext2D, width: number, height: number, marks: number) {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  context.globalCompositeOperation = "destination-out";
  for (let index = 0; index < marks; index += 1) {
    context.globalAlpha = 0.25 + random() * 0.6;
    context.beginPath();
    context.ellipse(random() * width, random() * height, 1 + random() * 9, 0.6 + random() * 2.4, random() * 0.4, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
}

const font = (size: number, weight = 700) => `${weight} ${size}px 'Archivo Variable', sans-serif`;

export const quaySign = () =>
  picture(1024, 128, (context, width, height) => {
    context.fillStyle = "#d8ccb0";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = font(84, 800);
    context.letterSpacing = "14px";
    context.fillText("MAIL QUAY", width / 2, 70);
    wear(context, width, height, 420);
  });

/** Every ship of the mail run was named after a wading bird. Only one still flies. */
export const shipBoard = () =>
  picture(768, 896, (context, width, height) => {
    context.fillStyle = "#1c211f";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "rgba(220, 226, 214, 0.05)";
    for (let index = 0; index < 46; index += 1) context.fillRect(0, (index * 97) % height, width, 3 + ((index * 7) % 18));
    context.textBaseline = "middle";
    context.fillStyle = "#e6dfcb";
    context.font = font(46, 700);
    context.fillText("SHIPS", 48, 64);
    context.fillRect(48, 104, width - 96, 3);
    const ships = [["Curlew", "sold"], ["Dunlin", "laid up"], ["Turnstone", "sold"], ["Whimbrel", "not back"], ["Sanderling", "laid up"], ["Knot", "sold"], ["Plover", "laid up"], ["Godwit", "out today"]];
    ships.forEach(([name, fate], index) => {
      const y = 168 + index * 88;
      const last = index === ships.length - 1;
      context.fillStyle = last ? "#ffc074" : "rgba(238, 231, 212, 0.8)";
      context.font = font(48, last ? 700 : 500);
      context.textAlign = "left";
      context.fillText(name, 48, y);
      const wide = context.measureText(name).width;
      context.textAlign = "right";
      context.font = font(38, 500);
      context.fillText(fate, width - 48, y);
      if (!last) context.fillRect(42, y + 1, wide + 12, 4);
    });
    context.textAlign = "left";
  });

/** Stencils for the container. */
export const containerMarks = () =>
  picture(1024, 512, (context, width, height) => {
    context.fillStyle = "#e6dcc4";
    context.textBaseline = "middle";
    context.font = font(400, 800);
    context.fillText("9", 60, 276);
    context.font = font(92, 800);
    context.letterSpacing = "8px";
    context.fillText("MAIL", 380, 150);
    context.font = font(44, 600);
    context.letterSpacing = "3px";
    context.fillText("OUTER RELAYS", 384, 244);
    context.fillText("KEEP DRY", 384, 308);
    // The mark of the service: a letter with a long bill.
    context.lineWidth = 12;
    context.strokeStyle = "#e6dcc4";
    context.strokeRect(392, 372, 130, 82);
    context.beginPath();
    context.moveTo(392, 372);
    context.lineTo(457, 420);
    context.lineTo(522, 372);
    context.moveTo(522, 396);
    context.lineTo(690, 432);
    context.stroke();
    wear(context, width, height, 900);
  });

export const hookNumber = (number: number) =>
  picture(128, 128, (context) => {
    context.fillStyle = "#d9cfb8";
    context.font = font(104, 800);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(number), 64, 70);
    wear(context, 128, 128, 50);
  });
