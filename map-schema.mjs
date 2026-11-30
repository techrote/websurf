export function validate(stages){
 if(!Array.isArray(stages)||stages.length<1||stages.length>64)throw Error('Expected 1–64 stages');
 for(const [i,s] of stages.entries()){
 if(!Array.isArray(s)||s.length!==8||!s.slice(0,7).every(Number.isFinite))throw Error('Invalid stage '+i);
 if(s.slice(0,3).some(v=>Math.abs(v)>12000)||Math.abs(s[3])>360||s[4]<200||s[4]>5000||s[5]<80||s[5]>1500||s[6]<.2||s[6]>4)throw Error('Stage dimensions out of range: '+i);
 if(!Array.isArray(s[7])||s[7].length>2||new Set(s[7]).size!==s[7].length||s[7].some(j=>!Number.isInteger(j)||j<0||j>=stages.length||j===i))throw Error('Invalid links: '+i);
 }
 const seen=new Set(),visit=i=>{if(seen.has(i))return;seen.add(i);stages[i][7].forEach(visit)};visit(0);
 if(seen.size!==stages.length||stages.filter(s=>!s[7].length).length!==1)throw Error('All stages must be reachable from stage 1, with exactly one finish');
 const end=stages.findIndex(s=>!s[7].length),canFinish=new Set([end]);for(let k=0;k<stages.length;k++)stages.forEach((s,i)=>{if(s[7].some(j=>canFinish.has(j)))canFinish.add(i)});
 if(canFinish.size!==stages.length)throw Error('Every stage must have a route to the finish');
 return stages;
}
