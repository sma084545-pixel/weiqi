// D4 acts on the whole history. The first matching orientation breaks ties.
export function orient(p:number,n:number,op:number){
  let r=Math.floor(p/n),c=p%n;
  if(op&4)[r,c]=[c,r];
  return (op&2?n-1-r:r)*n+(op&1?n-1-c:c);
}
export function canonical(points:number[],size:number){
  let chosen=0, key=points.join('.');
  for(let op=1;op<8;op++){
    const next=points.map(p=>orient(p,size,op)).join('.');
    if(next<key){chosen=op;key=next;}
  }
  return {key,restore:(p:number)=>orient(p,size,[0,1,2,3,4,6,5,7][chosen])};
}
