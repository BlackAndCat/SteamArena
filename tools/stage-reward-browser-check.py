"""在临时关卡配置副本中验证新版控制台奖励录入、校验、保存和刷新。"""
import json
import pathlib
import tempfile
import time
from unittest.mock import patch

import serve
from browser_probe import browser, preview_server, saved_records


ROOT = pathlib.Path(__file__).resolve().parent.parent


class IsolatedHandler(serve.NoCache):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        # 仅开放下方已重定向到临时副本的写入接口，拒绝正式配置的其他保存入口。
        if self.path != '/__stage-cars/save':
            return self.send_error(403)
        super().do_POST()

    def translate_path(self, path):
        if path.split('?')[0] == '/config/stage-cars.json':
            return serve.STAGE_CARS_FILE
        return super().translate_path(path)

    def log_message(self, *_args):
        pass


def evaluate(cdp, expression):
    result = cdp.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})
    if 'exceptionDetails' in result:
        raise RuntimeError(result['exceptionDetails'])
    return result['result'].get('value')


def wait(cdp, expression):
    for _ in range(200):
        try:
            if evaluate(cdp, expression):
                return
        except RuntimeError:
            pass
        time.sleep(.1)
    raise AssertionError(f'页面状态超时：{expression}')


def run():
    with tempfile.TemporaryDirectory(prefix='stage-reward-') as directory:
        cars = pathlib.Path(directory, 'stage-cars.json')
        cars.write_bytes((ROOT / 'config/stage-cars.json').read_bytes())
        with patch.object(serve, 'STAGE_CARS_FILE', str(cars)):
            with preview_server(IsolatedHandler, wait_for_writes=True) as server, \
                    browser(hide_scrollbars=False, software=True) as cdp:
                cdp.sock.settimeout(45)
                url = f'http://127.0.0.1:{server.server_port}/tools/console.html#/stage/0,1/text'
                cdp.call('Page.navigate', {'url': url})
                wait(cdp, '!![...document.querySelectorAll(".stage-body .fs")].find(n=>n.querySelector("h3")?.textContent==="过关奖励")')
                # 同一条奖励记录的 DOM 由新控制台即时重建，按字段标签逐次录入。
                setup = '''(()=>{
                  const box=[...document.querySelectorAll('.stage-body .fs')].find(n=>n.querySelector('h3')?.textContent==='过关奖励');
                  if(!box)throw new Error('奖励区未打开');
                  box.querySelectorAll('.ritem .mini-btn').forEach(b=>b.click());
                  const add=[...box.querySelectorAll('button')].find(b=>b.textContent.includes('加一项'));
                  const set=(node,value,event='input')=>{node.value=value;node.dispatchEvent(new Event(event,{bubbles:true}));};
                  for(const [id,count,mt] of [['plate','3','1'],['tank_s','2','1']]){
                    add.click();let row=box.querySelector('.ritem:last-child');
                    set(row.querySelector('select'),id,'change');row=box.querySelector('.ritem:last-child');
                    set(row.querySelector('input[type=number]'),count);
                    set(row.querySelectorAll('select')[1],mt,'change');
                  }
                  const checks=[...box.querySelectorAll('label.check')];
                  const money=checks.find(x=>x.textContent.includes('发奖金')).querySelector('input');
                  const repair=checks.find(x=>x.textContent.includes('打赢免修理费')).querySelector('input');
                  money.checked=false;money.dispatchEvent(new Event('change',{bubbles:true}));
                  repair.checked=true;repair.dispatchEvent(new Event('change',{bubbles:true}));
                  return {rows:box.querySelectorAll('.ritem').length,prizeDisabled:[...box.querySelectorAll('label.field')]
                    .find(x=>x.textContent.includes('奖金')).querySelector('input').disabled};
                })()'''
                initial = evaluate(cdp, setup)
                assert initial == {'rows': 2, 'prizeDisabled': True}, initial
                invalid = evaluate(cdp, '''(()=>{
                  const row=document.querySelector('.stage-body .ritem');
                  const input=row.querySelector('input[type=number]');
                  input.value='0';input.dispatchEvent(new Event('input',{bubbles:true}));
                  document.querySelector('.stage-head .btn.primary').click();return true;
                })()''')
                assert invalid
                wait(cdp, 'document.querySelector("#toast")?.textContent.includes("数量要是正整数")')
                assert saved_records(cars)['0:1']['rewardItems'] != [
                    {'id': 'plate', 'count': 3, 'mt': 1}, {'id': 'tank_s', 'count': 2, 'mt': 1}]
                evaluate(cdp, '''(()=>{
                  const input=document.querySelector('.stage-body .ritem input[type=number]');
                  input.value='3';input.dispatchEvent(new Event('input',{bubbles:true}));
                  document.querySelector('.stage-head .btn.primary').click();return true;
                })()''')
                for _ in range(200):
                    record = saved_records(cars)['0:1']
                    if record.get('rewardItems') == [{'id': 'plate', 'count': 3, 'mt': 1},
                                                     {'id': 'tank_s', 'count': 2, 'mt': 1}]:
                        break
                    time.sleep(.1)
                else:
                    raise AssertionError('奖励行没有写进临时配置：' + str(record.get('rewardItems')))
                assert record['rewardMoney'] is False and record['victoryRepairFree'] is True, record
                cdp.call('Page.navigate', {'url': url.replace('console.html#', 'console.html?reward-reload=1#')})
                wait(cdp, 'location.search.includes("reward-reload=1") && '
                          '!![...document.querySelectorAll(".stage-body .fs")].find(n=>n.querySelector("h3")?.textContent==="过关奖励")')
                restored = evaluate(cdp, '''(()=>{
                  const box=[...document.querySelectorAll('.stage-body .fs')].find(n=>n.querySelector('h3')?.textContent==='过关奖励');
                  return {items:[...box.querySelectorAll('.ritem')].map(row=>({id:row.querySelector('select').value,
                    count:row.querySelector('input[type=number]').value,mt:row.querySelectorAll('select')[1].value})),
                    money:[...box.querySelectorAll('label.check')].find(x=>x.textContent.includes('发奖金')).querySelector('input').checked};
                })()''')
                assert restored == {'items': [{'id': 'plate', 'count': '3', 'mt': '1'},
                                               {'id': 'tank_s', 'count': '2', 'mt': '1'}], 'money': False}, restored
                evaluate(cdp, '''(()=>{
                  while(document.querySelector('.stage-body .ritem .mini-btn'))
                    document.querySelector('.stage-body .ritem .mini-btn').click();
                  document.querySelector('.stage-head .btn.primary').click();return true;
                })()''')
                for _ in range(200):
                    if saved_records(cars)['0:1'].get('rewardItems') == []:
                        break
                    time.sleep(.1)
                else:
                    detail = evaluate(cdp, '''JSON.stringify({hash:location.hash,toast:document.querySelector('#toast')?.textContent,
                      status:document.querySelector('#status')?.title,rows:document.querySelectorAll('.stage-body .ritem').length,
                      frame:document.querySelector('#garage-layer iframe')?.contentWindow?.Garage?.info()?.target})''')
                    raise AssertionError(f'清空奖励未保存：{detail}')
                return {'saved': record['rewardItems'], 'restored': restored['items'], 'cleared': []}


if __name__ == '__main__':
    print(json.dumps(run(), ensure_ascii=False))
