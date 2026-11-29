"""Trusted homelab deployment controller; never runs in the application container."""
import json, os, pathlib, re, ssl, subprocess, time, urllib.request

def needs_deploy(current, desired): return current != desired
def image_tag(version, revision):
    if not re.fullmatch(r'\d+\.\d+\.\d+', version) or not re.fullmatch(r'[a-f0-9]{40}', revision):
        raise ValueError('Invalid release identity')
    return version + '-' + revision[:12]
def next_delay(success): return 60

def deployment_ready(containers, revision):
    roles={c['Config'].get('Labels',{}).get('com.docker.compose.service'):c for c in containers}
    app=roles.get('app',{});ocr=roles.get('ocr',{})
    return (app.get('State',{}).get('Health',{}).get('Status')=='healthy'
            and ocr.get('State',{}).get('Health',{}).get('Status')=='healthy'
            and 'APP_REVISION='+revision in app.get('Config',{}).get('Env',[]))


def run(args, cwd=None, capture=False, env=None):
    return subprocess.run(args, cwd=cwd, check=True, text=True, stdout=subprocess.PIPE if capture else None, env=env).stdout

class Controller:
    def __init__(self, config, state_dir='/state'):
        self.config = config
        self.state_dir = pathlib.Path(state_dir); self.state_dir.mkdir(parents=True, exist_ok=True)
        self.repo = self.state_dir / 'repo'
        self.ctx = ssl.create_default_context(cadata=config['portainer_certificate'])
        self.ctx.check_hostname = False  # Trust the provisioned certificate for this fixed LAN endpoint.
        self.state_path = self.state_dir / 'deployed.json'
    def api(self, path, method='GET', payload=None):
        data = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(self.config['portainer_url'] + path, data=data, method=method, headers={'X-API-Key':self.config['portainer_key'],'Content-Type':'application/json'})
        with urllib.request.urlopen(req, context=self.ctx, timeout=240) as res:
            raw=res.read(); return json.loads(raw) if raw else None
    def state(self):
        return json.loads(self.state_path.read_text()) if self.state_path.exists() else {}
    def save(self, state):
        tmp=self.state_path.with_suffix('.tmp');tmp.write_text(json.dumps(state));tmp.replace(self.state_path)
    def update_stack(self, content):
        cfg=self.config
        return self.api(f"/api/stacks/{cfg['stack_id']}?endpointId={cfg['endpoint_id']}", 'PUT', {'StackFileContent':content,'Env':[],'Prune':False,'PullImage':False})
    def wait_healthy(self, revision):
        deadline=time.time()+240
        while time.time()<deadline:
            ids=run(['docker','ps','-q','--filter','label=com.docker.compose.project=fuel-dash'],capture=True).split()
            if ids and deployment_ready(json.loads(run(['docker','inspect',*ids],capture=True)),revision): return
            time.sleep(5)
        raise RuntimeError('Expected application revision or OCR health check failed')
    def step(self):
        if not self.repo.exists(): run(['git','clone','--branch','main','--single-branch',self.config['repository'],str(self.repo)])
        run(['git','fetch','origin','main'],cwd=self.repo)
        revision=run(['git','rev-parse','origin/main'],cwd=self.repo,capture=True).strip()
        old=self.state()
        if not needs_deploy(old.get('revision'),revision): return False
        run(['git','checkout','--detach',revision],cwd=self.repo)
        package=json.loads((self.repo/'package.json').read_text());version=package['version'];tag=image_tag(version,revision)
        schema=package['fuelDashSchemaVersion']
        if old and old.get('schema',1)!=schema: raise RuntimeError('Schema-changing deployment requires a tested explicit migration; current release retained')
        env={**os.environ,'DOCKER_BUILDKIT':'0'}
        run(['docker','build','--memory','2g','--cpu-period','100000','--cpu-quota','200000','--build-arg','APP_REVISION='+revision,'--build-arg','APP_VERSION='+version,'-t','fuel-dash-app:'+tag,'.'],cwd=self.repo,env=env)
        ocr_tree=run(['git','rev-parse',revision+':ocr'],cwd=self.repo,capture=True).strip()
        ocr_tag=old.get('ocr_tag')
        if old.get('ocr_tree')!=ocr_tree or not ocr_tag:
            run(['docker','build','--memory','3g','--cpu-period','100000','--cpu-quota','200000','-f','ocr/Dockerfile','-t','fuel-dash-ocr:'+tag,'.'],cwd=self.repo,env=env)
            ocr_tag=tag
        compose_env={**os.environ,'IMAGE_TAG':tag,'OCR_TAG':ocr_tag,'APP_REVISION':revision,'LAN_IP':self.config['lan_ip'],'APP_PORT':str(self.config['port']),'APP_ORIGIN':self.config['app_origin']}
        content=json.loads(run(['docker','compose','-p','fuel-dash','-f','compose.yaml','config','--format','json'],cwd=self.repo,capture=True,env=compose_env))
        content.pop('name',None)
        for service in content['services'].values():
            service.pop('build',None)
            for mount in service.get('volumes',[]):
                if mount.get('type')=='bind': raise RuntimeError('Unexpected host bind mount')
        text=json.dumps(content)
        ids=run(['docker','ps','-q','--filter','label=com.docker.compose.project=fuel-dash','--filter','label=com.docker.compose.service=app'],capture=True).split()
        if ids: run(['docker','exec',ids[0],'node','--import','tsx','scripts/backup.ts'])
        try:
            self.update_stack(text);self.wait_healthy(revision)
        except Exception:
            if old.get('compose'): self.update_stack(old['compose'])
            raise
        self.save({'revision':revision,'schema':schema,'version':version,'image_tag':tag,'ocr_tag':ocr_tag,'ocr_tree':ocr_tree,'compose':text,'deployed_at':time.time()})
        print('Deployed',version,revision,flush=True);return True

def main():
    controller=Controller(json.loads(pathlib.Path('/secrets/config.json').read_text()))
    while True:
        try: controller.step()
        except Exception as exc:
            # Avoid printing request headers or credential-bearing configuration.
            print('Update failed:',type(exc).__name__,str(exc)[:300],flush=True)
        time.sleep(60)
if __name__=='__main__': main()
