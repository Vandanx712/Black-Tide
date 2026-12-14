type KeyPressHandler = () => void

export class InputManager {
    private readonly heldKeys = new Set<string>()
    private readonly pressHandlers = new Map<string, KeyPressHandler[]>()

    constructor (){
        window.addEventListener("keydown",this.handleKeyDown)
        window.addEventListener("keyup",this.handleKeyUp)
        window.addEventListener("blur",this.handleBlur)
    }

    public isDown(code:string):boolean{
        return this.heldKeys.has(code)
    }

    public onPress(code:string,handler:KeyPressHandler):void{
        const list = this.pressHandlers.get(code) ?? []
        list.push(handler)
        this.pressHandlers.set(code,list)
    }

    private readonly handleKeyDown = (e: KeyboardEvent):void =>{
        const target = e.target as HTMLElement | null
        if (
            target &&
            (target.tagName === "INPUT" ||
             target.tagName === "TEXTAREA" ||
             target.tagName === "SELECT" ||
             target.isContentEditable)
        ) {
            return
        }
        if(e.code === "Space" && !(target && target.tagName === "BUTTON")){
            e.preventDefault()
        }
        this.heldKeys.add(e.code)

        if(!e.repeat){
            const handles = this.pressHandlers.get(e.code)
            if(handles){
                for(const fn of handles) fn()
            }
        }
    }

    private readonly handleKeyUp = (e:KeyboardEvent):void =>{
        this.heldKeys.delete(e.code)
    }

    private readonly handleBlur = ():void =>{
        this.heldKeys.clear()
    }

    public dispose():void{
        window.removeEventListener("keydown",this.handleKeyDown)
        window.removeEventListener("keyup",this.handleKeyUp)
        window.removeEventListener("blur",this.handleBlur)
        this.heldKeys.clear()
        this.pressHandlers.clear()
    }
}