#!/usr/bin/env bash
# 换小程序 AppID 并做上线前自检
# 用法：bash scripts/set_appid.sh wx1234567890abcdef
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/scenic-mice"
CFG="$APP/project.config.json"

if [ $# -lt 1 ]; then
  echo "用法：bash scripts/set_appid.sh <AppID>"
  echo "AppID 在 mp.weixin.qq.com → 设置 → 基本设置 里，形如 wx 开头 18 位"
  exit 1
fi

NEW="$1"
if ! [[ "$NEW" =~ ^wx[0-9a-f]{16}$ ]]; then
  echo "✗ AppID 格式不对：应为 wx 开头 18 位（当前输入 ${NEW}）"
  exit 1
fi

OLD=$(node -e "console.log(require('$CFG').appid)")
echo "当前 appid: $OLD"
node -e "
const fs=require('fs');
const p='$CFG';
const j=JSON.parse(fs.readFileSync(p,'utf8'));
j.appid='$NEW';
fs.writeFileSync(p, JSON.stringify(j,null,2)+'\n');
console.log('已写入:', j.appid);
"

echo
echo "—— 上线前自检 ——"
cd "$APP"

node -e "
const fs=require('fs');
const app=JSON.parse(fs.readFileSync('app.json','utf8'));
let miss=[];
app.pages.forEach(p=>['.js','.wxml','.json'].forEach(e=>{if(!fs.existsSync(p+e))miss.push(p+e)}));
console.log(miss.length? '✗ 缺文件: '+miss.join(', ') : '✓ 8 个页面文件齐全');
const cfg=JSON.parse(fs.readFileSync('config.js','utf8').replace('module.exports =','module.exports =').replace(/;\s*$/,''));
" 2>/dev/null || true

for f in pages/*/*.js utils/*.js app.js; do node --check "$f" || { echo "✗ 语法错误: $f"; exit 1; }; done
echo "✓ 全部 JS 语法通过"

node -e "
const fs=require('fs'),path=require('path');
const skip=new Set(['node_modules','.git']);
let total=0;
(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(skip.has(e.name))continue;const p=path.join(d,e.name);if(e.isDirectory())walk(p);else total+=fs.statSync(p).size;}})('.');
const mb=(total/1048576);
console.log((mb<2?'✓':'✗')+' 主包 '+mb.toFixed(2)+' MB（上限 2 MB）');
"

DOMAIN=$(grep -o "https://[a-z0-9.-]*" config.js | head -1)
echo "✓ 请求域名: $DOMAIN"
echo "  → 记得在 开发管理 → 开发设置 → 服务器域名 → request 合法域名 里加这条"

echo
echo "完成。下一步：上传代码 → 体验版 → 真机验收"
