import * as THREE from "three"

export interface EngineCallbacks {
    onFixedUpdate: (dt: number) => void;
    onRender?: (alpha: number, frameDt:number) => void;
    onBeforeFrame?: () => void;
    onAfterFrame?: () => void;
}

export class Engine{
    public static readonly FIXED_DT = 1 / 60
    private static readonly MAX_FRAME_DELTA = 0.1

    public readonly scene : THREE.Scene
    public readonly camera : THREE.PerspectiveCamera
    public readonly renderer : THREE.WebGLRenderer

    public timeScale = 1 
    public paused = false 
    public fixedTickCount = 0

    private readonly container : HTMLElement
    private readonly callbacks : EngineCallbacks
    private rafId : number | null = null
    private lastTimestamp = 0
    private accumulator = 0
    private hitStopTimer = 0
    private hitStopScale = 1

    constructor(container: HTMLElement, callbacks: EngineCallbacks){
        this.container = container
        this.callbacks = callbacks

        this.scene = new THREE.Scene()
        this.scene.background = new THREE.Color(0x5eb8e0)

        const width = container.clientWidth || window.innerWidth
        const height = container.clientHeight || window.innerHeight

        this.camera = new THREE.PerspectiveCamera(55, width / height, 0.5, 5000)
        this.camera.position.set(18,12,24)

        this.renderer = new THREE.WebGLRenderer({antialias:true,powerPreference:"high-performance"})
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,2))
        this.renderer.setSize(width,height)
        this.renderer.shadowMap.enabled = true
        this.renderer.shadowMap.type = THREE.PCFShadowMap
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping
        this.renderer.toneMappingExposure = 1.05
    
        container.appendChild(this.renderer.domElement)
        window.addEventListener("resize",this.handleResize)
    }

    public start():void{
        if(this.rafId !== null) return
        this.lastTimestamp = performance.now()
        this.rafId = requestAnimationFrame(this.loop)
    }

    public stop():void{
        if(this.rafId === null) return
        cancelAnimationFrame(this.rafId)
        this.rafId = null
    }

    public triggerHitStop(durationSec = 0.065, scale = 0.2):void{
        this.hitStopTimer = Math.max(this.hitStopTimer, durationSec)
        this.hitStopScale = scale
    }

    private readonly loop = (timestamp:number):void =>{
        this.callbacks.onBeforeFrame?.()

        const rawDeltaSec = (timestamp - this.lastTimestamp) / 1000
        this.lastTimestamp = timestamp

        const clampedDelta = Math.min(rawDeltaSec, Engine.MAX_FRAME_DELTA)

        if(!this.paused){
            let effectiveScale = this.timeScale
            if(this.hitStopTimer > 0){
                this.hitStopTimer = Math.max(0, this.hitStopTimer - clampedDelta)
                effectiveScale *= this.hitStopScale
            }
            this.accumulator += clampedDelta * effectiveScale

            while(this.accumulator >= Engine.FIXED_DT){
                this.callbacks.onFixedUpdate(Engine.FIXED_DT)
                this.fixedTickCount += 1
                this.accumulator -= Engine.FIXED_DT
            }
        }

        const alpha = this.accumulator / Engine.FIXED_DT
        this.callbacks.onRender?.(alpha,clampedDelta)

        this.renderer.render(this.scene,this.camera)
        this.callbacks.onAfterFrame?.()

        this.rafId = requestAnimationFrame(this.loop)
    }

    private readonly handleResize = ():void =>{
        const width = this.container.clientWidth || window.innerWidth
        const height = this.container.clientHeight || window.innerHeight
        this.camera.aspect = width / height
        this.camera.updateProjectionMatrix()
        this.renderer.setSize(width,height)
    }

    public dispose():void{
        this.stop()
        window.removeEventListener("resize",this.handleResize)
        this.renderer.dispose()
        if(this.renderer.domElement.parentElement === this.container){
            this.container.removeChild(this.renderer.domElement)
        }
    }
}