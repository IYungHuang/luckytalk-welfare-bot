import { describe, expect, it } from 'vitest'
import { TETRIS_CLIENT_JS } from '../../src/cli/h5-tetris-client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const arcadeSrc = readFileSync(resolve(process.cwd(), 'src/cli/h5-arcade.ts'), 'utf8')

describe('Tetris Effect 3D Upgrade', () => {
	it('parses TETRIS_CLIENT_JS cleanly with zero unescaped template interpolations', () => {
		expect(() => new Function(TETRIS_CLIENT_JS)).not.toThrow()
		expect(TETRIS_CLIENT_JS).not.toContain('${')
	})

	it('preserves all required DOM IDs and QA globals across h5-arcade and h5-tetris-client', () => {
		const requiredIds = [
			'tet-start',
			'tet-pause',
			'tet-m-coop',
			'tet-m-vs',
			'tet-world-btn',
			'tet-world-lbl',
			'tet-fx-btn',
			'tet-mute-btn',
			'tet-cfg-btn',
			'tet-fs-btn',
			'tet-lv',
			'tet-cfg-bar',
			'tet-das',
			'tet-arr',
			'tet-sdf',
			'tet-preset',
			'tet-ghost-btn',
			'tet-vol',
			'tet-coop-st',
			'tet-bar',
			'tet-stage',
			'tet-bg-cv',
			'tet-cv',
			't-hold',
			't-rot',
			't-ccw',
			't-rot180',
			't-hard',
			't-l',
			't-soft',
			't-r',
			'tet-zone-btn',
			'tet-zone-fill',
			'tet-next',
			'tet-next-2',
			'tet-next-3',
			'tet-hold',
			'tet-sc',
			'tet-ln',
			'tet-goal',
			'tet-goalmode',
			'tet-daily',
			'tet-load-btn',
			'tet-file-in',
			'tet-rank',
			'tet-audio-st',
			'tet-track-sel',
			'tet-mates',
			'tet-chain-pill',
			'tet-b2b-pill',
			'tet-spin-pill',
			'tet-result',
			'tet-res-retry',
			'tet-res-close',
		]
		for (const id of requiredIds) {
			expect(arcadeSrc, `missing id="${id}"`).toContain(`id="${id}"`)
		}
		for (const hook of [
			'window.__TETRIS_ON_STATE__',
			'window.__TETRIS_DEBUG__',
			'window.__TETRIS_GOAL_TEST__',
			'window.__TETRIS_DAILY_TEST__',
			'window.__TETRIS_POLISH_TEST__',
			'window.__TETRIS_QA__',
		]) {
			expect(TETRIS_CLIENT_JS, `missing ${hook}`).toContain(hook)
		}
	})

	it('includes 3D chamfered crystal cubes, volumetric ghost, 4 world normal maps, and thresholded Bloom', () => {
		expect(TETRIS_CLIENT_JS).toContain('PMREMGenerator')
		expect(TETRIS_CLIENT_JS).toContain('buildChamferCubeGeo')
		expect(TETRIS_CLIENT_JS).toContain('buildHologramCubeGeo')
		expect(TETRIS_CLIENT_JS).toContain('tet-crystal-cube-v1')
		expect(TETRIS_CLIENT_JS).toContain('MeshPhysicalMaterial')
		expect(TETRIS_CLIENT_JS).toContain('LinearMipmapLinearFilter')
		expect(TETRIS_CLIENT_JS).not.toContain('shadowBlockIM')
		expect(TETRIS_CLIENT_JS).toContain('outerBlockIM')
		expect(TETRIS_CLIENT_JS).toContain('previewIM')
		expect(TETRIS_CLIENT_JS).toContain('ghostBlockIM')
		expect(TETRIS_CLIENT_JS).toContain('ghostFillIM')
		expect(TETRIS_CLIENT_JS).toContain('guideBeamIM')
		expect(TETRIS_CLIENT_JS).toContain('shatterIM')
		expect(TETRIS_CLIENT_JS).toContain('garbageIM')
		expect(TETRIS_CLIENT_JS).toContain('uThreshold')
		expect(TETRIS_CLIENT_JS).toContain('seaglass')
		expect(TETRIS_CLIENT_JS).toContain('brushed')
		expect(TETRIS_CLIENT_JS).toContain('icefacet')
		expect(TETRIS_CLIENT_JS).toContain('circuit')
		expect(TETRIS_CLIENT_JS).toContain('tet-3d-on')
	})

	it('includes holographic cockpit HUD: 3D preview vitrines, 4-stem mixer, progress ring, EQ and PB', () => {
		const cockpitIds = [
			'tet-hold-box',
			'tet-hold-st',
			'tet-next-box',
			'tet-zone-prog',
			'tet-zone-core',
			'tet-stage-tag',
			'tet-wseg-0',
			'tet-wseg-1',
			'tet-wseg-2',
			'tet-st-0',
			'tet-st-1',
			'tet-st-2',
			'tet-st-3',
			'tet-sc-delta',
			'tet-mul-tag',
			'tet-lpm-tag',
			'tet-tech-ts',
			'tet-tech-tet',
			'tet-tech-cmb',
			'tet-grade-pill',
			'tet-eq-cv',
			'tet-coop-row',
		]
		for (const id of cockpitIds) {
			expect(arcadeSrc, `missing cockpit id="${id}"`).toContain(`id="${id}"`)
		}
		expect(TETRIS_CLIENT_JS).toContain('toggleUserStem')
		expect(TETRIS_CLIENT_JS).toContain('getStemLevels')
		expect(TETRIS_CLIENT_JS).toContain('syncPreviewInstances')
		expect(TETRIS_CLIENT_JS).toContain('triggerHoldSpin')
		expect(TETRIS_CLIENT_JS).toContain('triggerNextAdvance')
		expect(TETRIS_CLIENT_JS).toContain("TETRIS_PB_KEY = 'tetris.pb.v1'")
		expect(TETRIS_CLIENT_JS).toContain('computeTetGrade')
		expect(TETRIS_CLIENT_JS).toContain('drawEqBars')
		expect(TETRIS_CLIENT_JS).toContain('flashKbd')
		// Keep .tet-wing free of backdrop-filter so WebGL 3D preview blocks stay crisp
		expect(arcadeSrc).not.toMatch(/\.tet-wing\{[^}]*backdrop-filter/)
	})

	it('includes panoramic 4-world environments, procedural terrain shader, and world shockwaves', () => {
		expect(TETRIS_CLIENT_JS).toContain('makeAtmosNoiseTexture')
		expect(TETRIS_CLIENT_JS).toContain('terrainMat')
		expect(TETRIS_CLIENT_JS).toContain('triggerWorldShock')
		expect(TETRIS_CLIENT_JS).toContain('mantaMeshes')
		expect(TETRIS_CLIENT_JS).toContain('cometIM')
		expect(TETRIS_CLIENT_JS).toContain('quantumShardsIM')
		expect(TETRIS_CLIENT_JS).toContain('skyStarLayer')
		expect(TETRIS_CLIENT_JS).toContain('sunsetMtnMat')
		expect(TETRIS_CLIENT_JS).toContain('corePlasmaMat')
		expect(TETRIS_CLIENT_JS).toContain('coreShellMat')
		expect(TETRIS_CLIENT_JS).toContain('buildQuantumShardGeo')
		expect(TETRIS_CLIENT_JS).toContain('tet-quantum-shard-v1')
		// Removed coarse pillars, cones, buildings, and pylons
		expect(TETRIS_CLIENT_JS).not.toContain('coralIM')
		expect(TETRIS_CLIENT_JS).not.toContain('cityIM')
		expect(TETRIS_CLIENT_JS).not.toContain('crystalRingIM')
		expect(TETRIS_CLIENT_JS).not.toContain('pylonIM')
	})

	it('includes 3-act collapse failure animation, shockwaves, and uFail shader', () => {
		expect(TETRIS_CLIENT_JS).toContain('triggerFailureCollapse')
		expect(TETRIS_CLIENT_JS).toContain('deathCells')
		expect(TETRIS_CLIENT_JS).toContain('triggerShockwave3D')
		expect(TETRIS_CLIENT_JS).toContain('uFail')
		expect(TETRIS_CLIENT_JS).toContain('MATRIX OVERLOAD')
	})

	it('includes wide-angle anchored orbital camera parallax and deep well ribs', () => {
		expect(TETRIS_CLIENT_JS).toContain('PerspectiveCamera(62')
		expect(TETRIS_CLIENT_JS).toContain('camBaseZ')
		expect(TETRIS_CLIENT_JS).toContain('kickCamera')
		expect(TETRIS_CLIENT_JS).toContain('orbitYaw')
		expect(TETRIS_CLIENT_JS).toContain('orbitPitch')
		expect(TETRIS_CLIENT_JS).toContain('smoothPtrX')
	})

	it('includes 180° rotation, 3-corner T-Spin, Back-to-Back, Perfect Clear and result modal', () => {
		expect(TETRIS_CLIENT_JS).toContain('KICKS_180')
		expect(TETRIS_CLIENT_JS).toContain('detectTSpin')
		expect(TETRIS_CLIENT_JS).toContain('isPerfectClear')
		expect(TETRIS_CLIENT_JS).toContain('computeGarbageLines')
		expect(TETRIS_CLIENT_JS).toContain('openResultModal')
		expect(TETRIS_CLIENT_JS).toContain("playSfx('tspin')")
		expect(TETRIS_CLIENT_JS).toContain("playSfx('b2b')")
		expect(TETRIS_CLIENT_JS).toContain("playSfx('perfect')")
		expect(arcadeSrc).toContain('body.garbageSent')
	})

	it('includes high-FX performance optimizations: precompile, GPU particles, pooled audio/sparks, layout cache, compositor bars', () => {
		expect(TETRIS_CLIENT_JS).toContain('precompileAll')
		expect(TETRIS_CLIENT_JS).not.toContain('this.outerBlockMat.needsUpdate = true')
		expect(TETRIS_CLIENT_JS).toContain('uFlowY')
		expect(TETRIS_CLIENT_JS).toContain('uFlowZ')
		expect(TETRIS_CLIENT_JS).toContain('_noiseBuf')
		expect(TETRIS_CLIENT_JS).toContain('calloutCacheCv')
		expect(TETRIS_CLIENT_JS).toContain('getSparkSprite')
		expect(TETRIS_CLIENT_JS).toContain('measureLayout')
		expect(TETRIS_CLIENT_JS).toContain('adjustQualityScale')
		expect(TETRIS_CLIENT_JS).toContain('syncScoreToServer')
		expect(TETRIS_CLIENT_JS).toContain('scaleX(')
		expect(arcadeSrc).toContain('mateDomCache')
		expect(arcadeSrc).not.toMatch(/\.tet-kpi[^{]*\{[^}]*backdrop-filter/)
		expect(arcadeSrc).not.toMatch(/\.tet-zone-card[^{]*\{[^}]*backdrop-filter/)
	})
})
