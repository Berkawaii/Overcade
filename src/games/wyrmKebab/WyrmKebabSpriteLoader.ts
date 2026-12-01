import { CHEF_ROSTER, type ChefId } from './types';

export interface WyrmKebabAssets {
  bgTavern: HTMLImageElement | null;
  bgLava: HTMLImageElement | null;
  portraits: Partial<Record<ChefId, HTMLImageElement>>;
  chefs: Partial<Record<ChefId, HTMLImageElement>>;
  creatures: HTMLImageElement | null;
  stations: HTMLImageElement | null;
  dishes: HTMLImageElement | null;
  ingredientsA: HTMLImageElement | null;
  ingredientsB: HTMLImageElement | null;
  props: HTMLImageElement | null;
  overworldMap: HTMLImageElement | null;
  overworldWagon: HTMLImageElement | null;
  overworldLandmarks: HTMLImageElement | null;
  overworldProps: HTMLImageElement | null;
  loaded: boolean;
}

const DEFAULT_CELL_SIZE = 64;

function loadImg(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export class WyrmKebabSpriteLoader {
  public readonly assets: WyrmKebabAssets = {
    bgTavern: null,
    bgLava: null,
    portraits: {},
    chefs: {},
    creatures: null,
    stations: null,
    dishes: null,
    ingredientsA: null,
    ingredientsB: null,
    props: null,
    overworldMap: null,
    overworldWagon: null,
    overworldLandmarks: null,
    overworldProps: null,
    loaded: false,
  };

  private loadPromise: Promise<WyrmKebabAssets> | null = null;

  public loadAll(): Promise<WyrmKebabAssets> {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = (async () => {
      const [
        bgTavern,
        bgLava,
        creatures,
        stations,
        dishes,
        ingredientsA,
        ingredientsB,
        props,
        overworldMap,
        overworldWagon,
        overworldLandmarks,
        overworldProps,
        ...chefAndPortraitImgs
      ] = await Promise.all([
        loadImg('/assets/wyrmkebab/bg_tavern_floor.png'),
        loadImg('/assets/wyrmkebab/bg_lava_bridge.png'),
        loadImg('/assets/wyrmkebab/creatures_sheet.png'),
        loadImg('/assets/wyrmkebab/stations_sheet.png'),
        loadImg('/assets/wyrmkebab/dishes_sheet.png'),
        loadImg('/assets/wyrmkebab/ingredients_sheet_a.png'),
        loadImg('/assets/wyrmkebab/ingredients_sheet_b.png'),
        loadImg('/assets/wyrmkebab/props_sheet.png'),
        loadImg('/assets/wyrmkebab/overworld_map.png'),
        loadImg('/assets/wyrmkebab/overworld_wagon.png'),
        loadImg('/assets/wyrmkebab/overworld_landmarks.png'),
        loadImg('/assets/wyrmkebab/overworld_props.png'),
        ...CHEF_ROSTER.flatMap((c) => [loadImg(c.portraitUrl), loadImg(c.sheetUrl)]),
      ]);

      this.assets.bgTavern = bgTavern;
      this.assets.bgLava = bgLava;
      this.assets.creatures = creatures;
      this.assets.stations = stations;
      this.assets.dishes = dishes;
      this.assets.ingredientsA = ingredientsA;
      this.assets.ingredientsB = ingredientsB;
      this.assets.props = props;
      this.assets.overworldMap = overworldMap;
      this.assets.overworldWagon = overworldWagon;
      this.assets.overworldLandmarks = overworldLandmarks;
      this.assets.overworldProps = overworldProps;

      CHEF_ROSTER.forEach((chef, i) => {
        const portrait = chefAndPortraitImgs[i * 2];
        const sheet = chefAndPortraitImgs[i * 2 + 1];
        if (portrait) this.assets.portraits[chef.id] = portrait;
        if (sheet) this.assets.chefs[chef.id] = sheet;
      });

      this.assets.loaded = true;
      return this.assets;
    })();
    return this.loadPromise;
  }

  public drawCell(
    ctx: CanvasRenderingContext2D,
    sheet: HTMLImageElement | null | undefined,
    col: number,
    row: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    flipX = false,
    cellSize = DEFAULT_CELL_SIZE
  ): boolean {
    if (!sheet || !sheet.complete || sheet.naturalWidth === 0) return false;
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    if (flipX) {
      ctx.translate(dx + dw, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(
        sheet,
        col * cellSize,
        row * cellSize,
        cellSize,
        cellSize,
        0,
        0,
        dw,
        dh
      );
    } else {
      ctx.drawImage(
        sheet,
        col * cellSize,
        row * cellSize,
        cellSize,
        cellSize,
        dx,
        dy,
        dw,
        dh
      );
    }
    ctx.restore();
    ctx.imageSmoothingEnabled = prevSmooth;
    return true;
  }
}

export const sharedWyrmSprites = new WyrmKebabSpriteLoader();
