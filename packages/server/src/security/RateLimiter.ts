export class TokenBucket {
    private tokens: number
    private lastRefillMs: number
    private violations = 0
    private readonly capacity: number
    private readonly refilPerSec: number

    constructor(capacity = 120, refilPerSec = 85) {
        this.capacity = capacity
        this.refilPerSec = refilPerSec
        this.tokens = capacity
        this.lastRefillMs = performance.now()
    }

    public consume(cost = 1): boolean {
        const now = performance.now()
        const elapsedsec = Math.max(0, (now - this.lastRefillMs) / 1000)
        this.lastRefillMs = now
        this.tokens = Math.min(this.capacity, this.tokens + elapsedsec * this.refilPerSec)

        if (this.tokens >= cost) {
            this.tokens -= cost
            return true
        }
        this.violations += 1
        return false
    }


    public shouldKick(maxViolations = 25): boolean {
        return this.violations >= maxViolations;
    }
}