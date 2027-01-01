import {ApiError} from './position';

type Bucket = {until:number};
export type SearchRates = {ratePerMinute?:number; aiRatePerMinute?:number; globalPerMinute?:number};

function lane(perMinute:number, burst:number) {
  const step = 60_000 / perMinute;
  return {step, allowance:(Math.min(perMinute, burst)-1)*step};
}

/** Continuously refilled quotas. Admission and refund touch both counters atomically. */
export class Quota {
  private readonly clients = new Map<string,Bucket>();
  private readonly global:Bucket = {until:0};
  private readonly globalLane;
  private readonly moveLane;
  private readonly reviewLane;

  constructor(rates:Required<SearchRates>, burst:{global:number; ai:number; review:number}) {
    this.globalLane = lane(rates.globalPerMinute,burst.global);
    this.moveLane = lane(rates.aiRatePerMinute,burst.ai);
    this.reviewLane = lane(rates.ratePerMinute,burst.review);
  }

  take(ip:string,ai:boolean,now=Date.now()) {
    const key = ip+(ai?'/move':'/review');
    const client = this.clients.get(key)??{until:0};
    const local = ai?this.moveLane:this.reviewLane;
    const total = this.globalLane;
    const waitMs = Math.max(client.until-now-local.allowance,this.global.until-now-total.allowance);
    if(waitMs>0) {
      const seconds = Math.ceil(waitMs/1000);
      throw new ApiError('RATE_LIMITED',429,`请求较多，请在 ${seconds} 秒后重试。`,undefined,seconds);
    }
    this.clients.delete(key);
    this.clients.set(key,client);
    if(this.clients.size>512)this.clients.delete(this.clients.keys().next().value!);
    client.until = Math.max(client.until,now)+local.step;
    this.global.until = Math.max(this.global.until,now)+total.step;
    return () => {
      client.until -= local.step;
      this.global.until -= total.step;
    };
  }
}

export function searchQuota(extreme:boolean,options:SearchRates) {
  // At most the old one-minute burst, but a free slot no longer waits for a minute boundary.
  return new Quota({
    aiRatePerMinute:options.aiRatePerMinute??(extreme?8:24),
    ratePerMinute:options.ratePerMinute??(extreme?2:6),
    globalPerMinute:options.globalPerMinute??(extreme?12:36),
  },extreme?{ai:4,review:2,global:6}:{ai:12,review:6,global:18});
}
