import { mkdir, readFile, readdir, rename, rm, mkdtemp } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";
import { parseFrontmatter } from "./lib/mdx-text.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const palettes = [
  ["#1e1d18", "#efe3ca", "#efe3ca", "#746641"],
  ["#f4ecdb", "#6b4a2f", "#35291e", "#bfa982"],
  ["#efd28b", "#614515", "#31271c", "#896d39"],
  ["#f7ede3", "#7a2f2c", "#382622", "#b88e85"],
  ["#eff1e3", "#324a3f", "#26362d", "#92a498"],
  ["#f1efe8", "#3f3830", "#2d2923", "#9f968a"],
];

async function imageData(path) {
  const format = { ".jpg": "jpeg", ".jpeg": "jpeg", ".png": "png", ".webp": "webp" }[extname(path).toLowerCase()];
  if (!format) throw new Error(`Unsupported image format: ${path}`);
  return `data:image/${format};base64,${(await readFile(path)).toString("base64")}`;
}

async function render(configPath, destination) {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const reel = config.format === "reel";
  const height = reel ? 1920 : 1350;
  const footerLimit = reel ? 1540 : 1282;
  const reviewPath = resolve(root, config.review);
  const { fm } = parseFrontmatter(await readFile(reviewPath, "utf8"));
  const series = Number(fm.series);
  const score = Number(fm.score);
  const palette = palettes[series - 1];
  if (!palette || !fm.title || !fm.episode || !fm.score?.trim() ||
      !Number.isInteger(score * 2) || score < 0 || score > 5) {
    throw new Error("The review needs a title, series, episode and a score from 0 to 5 in half-point steps.");
  }

  const slides = [
    { id: "cover", title: fm.title, subtitle: `Lovejoy Series ${series} Episode ${fm.episode}`, ...config.cover },
    { id: "plot", title: "Plot in One Wink", ...config.plot },
    { id: "observation", title: "Divvy Observation", ...config.observation },
    ...(config.extra ? [{ id: "extra", ...config.extra }] : []),
    { id: "verdict", title: "Verdict", score, ...config.verdict },
    { id: "quote", title: "Quote + Score", score, ...config.quote },
    ...(config.fullReview ? [{ id: "full-review", title: "Full Review", score, ...config.fullReview }] : []),
  ];
  if (slides.length > 6) throw new Error("Choose an extra observation or a Full Review card.");
  const closing = slides.at(-1);
  closing.text = [...(closing.text ?? []), "Full review at TheDivvy.co.uk"];

  const prepared = await Promise.all(slides.map(async (slide) => {
    if (typeof slide.title !== "string" || !slide.title.trim() ||
        (slide.id !== "cover" && (!Array.isArray(slide.text) || !slide.text.length ||
         slide.text.some((paragraph) => typeof paragraph !== "string" || !paragraph.trim())))) {
      throw new Error(`Supply a title and copy for ${slide.id}.`);
    }
    const still = slide.image ?? (slide.id === "cover" ? fm.image : undefined);
    if (!still && !["quote", "full-review"].includes(slide.id)) {
      throw new Error(`Choose an image for ${slide.id}.`);
    }
    const imagePath = still?.startsWith("/images/") ? join(root, "public", still) : still && resolve(root, still);
    return { ...slide, image: imagePath ? await imageData(imagePath) : null };
  }));

  const output = resolve(destination);
  const parent = dirname(output);
  await mkdir(parent, { recursive: true });
  const temporary = await mkdtemp(join(parent, ".carousel-"));
  try {
    const html = await readFile(join(root, "instagram/carousel.html"), "utf8");
    const browser = await puppeteer.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.setViewport({ width: 1080, height, deviceScaleFactor: 1 });
      for (const [index, slide] of prepared.entries()) {
        await page.setContent(html);
        await page.evaluate(async ({ slide, palette, reel, footerLimit }) => {
          document.body.classList.toggle("reel", reel);
          const main = document.querySelector("main");
          main.className = slide.image ? slide.id : `${slide.id} no-image`;
          for (const [index, name] of ["paper", "accent", "ink", "rule"].entries()) {
            main.style.setProperty(`--${name}`, palette[index]);
          }
          main.style.setProperty("--gold", "#deaa1d");
          main.querySelector("h1").textContent = slide.title;
          if (slide.subtitle) {
            const subtitle = main.querySelector(".subtitle");
            subtitle.textContent = slide.subtitle;
            subtitle.hidden = false;
          }
          if (slide.image) {
            const still = main.querySelector("img");
            still.src = slide.image;
            still.hidden = false;
            await still.decode();
          }
          for (const paragraph of slide.text ?? []) {
            const p = document.createElement("p");
            p.textContent = paragraph;
            main.querySelector(".copy").append(p);
          }
          if (slide.score !== undefined) {
            const stars = main.querySelector(".stars");
            for (let position = 0; position < 5; position++) {
              const star = document.createElement("span");
              star.className = "star";
              star.textContent = "★";
              const fill = document.createElement("span");
              fill.textContent = "★";
              fill.style.width = `${Math.max(0, Math.min(1, slide.score - position)) * 100}%`;
              star.append(fill);
              stars.append(star);
            }
          }
          main.querySelector(".note").textContent = slide.note ?? "";
          await document.fonts.ready;
          const footer = main.querySelector("footer");
          if (footer.getBoundingClientRect().bottom > footerLimit || main.scrollWidth > 1080) {
            throw new Error(`Shorten the copy on ${slide.id}.`);
          }
        }, { slide, palette, reel, footerLimit });
        await page.screenshot({ path: join(temporary, `0${index + 1}-${slide.id}.png`) });
      }
    } finally {
      await browser.close();
    }
    // Reserve the output directory so a rerun cannot replace an existing carousel.
    await mkdir(output);
    for (const file of await readdir(temporary)) {
      await rename(join(temporary, file), join(output, file));
    }
    console.log(`Rendered ${prepared.length} slides to ${output}`);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

const [configPath, destination] = process.argv.slice(2);
if (!configPath || !destination) {
  console.error("Usage: node scripts/generate-instagram.mjs <carousel.json> <new-output-directory>");
  process.exitCode = 1;
} else {
  try {
    await render(configPath, destination);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
