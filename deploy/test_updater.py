import unittest
from updater import needs_deploy, image_tag, next_delay
class Updates(unittest.TestCase):
 def test_source_commit_change_needs_a_build(self):
  self.assertTrue(needs_deploy('a'*40,'b'*40))
  self.assertFalse(needs_deploy('a'*40,'a'*40))
 def test_failed_build_does_not_advance_revision(self):
  self.assertEqual(next_delay(False),60)
 def test_release_identity_includes_source_revision(self):
  self.assertEqual(image_tag('1.2.1','a'*40),'1.2.1-'+('a'*12))
if __name__=='__main__':unittest.main()

class ComposeIdentity(unittest.TestCase):
 def test_resolved_volumes_keep_application_project_identity(self):
  import json, pathlib, subprocess, shutil
  if not shutil.which('docker'): self.skipTest('docker compose not installed')
  root=pathlib.Path(__file__).resolve().parent.parent
  d=json.loads(subprocess.check_output(['docker','compose','-p','fuel-dash','-f',str(root/'compose.yaml'),'config','--format','json'],text=True))
  self.assertEqual(d['volumes']['database']['name'],'fuel-dash_database')

class DeploymentHealth(unittest.TestCase):
 def test_old_healthy_revision_and_unhealthy_ocr_do_not_count_as_success(self):
  from updater import deployment_ready
  app={'Config':{'Labels':{'com.docker.compose.service':'app'},'Env':['APP_REVISION=old']},'State':{'Health':{'Status':'healthy'}}}
  ocr={'Config':{'Labels':{'com.docker.compose.service':'ocr'}},'State':{'Health':{'Status':'healthy'}}}
  self.assertFalse(deployment_ready([app,ocr],'new'))
  app['Config']['Env']=['APP_REVISION=new'];self.assertTrue(deployment_ready([app,ocr],'new'))
  ocr['State']['Health']['Status']='unhealthy';self.assertFalse(deployment_ready([app,ocr],'new'))

class FailureRetention(unittest.TestCase):
 def test_build_failure_keeps_last_successful_state_and_never_calls_portainer(self):
  import json, pathlib, tempfile, subprocess
  from unittest.mock import patch, Mock
  from updater import Controller
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp);repo=root/'repo';repo.mkdir();(repo/'package.json').write_text(json.dumps({'version':'1.2.1','fuelDashSchemaVersion':1}))
   c=Controller.__new__(Controller);c.repo=repo;c.config={};c.state_path=root/'deployed.json';old={'revision':'a'*40,'schema':1};c.save(old);c.api=Mock()
   def external(args,**kwargs):
    if args[:3]==['git','rev-parse','origin/main']: return 'b'*40
    if args[:2]==['docker','build']: raise subprocess.CalledProcessError(1,args)
    return ''
   with patch('updater.run',side_effect=external):
    with self.assertRaises(subprocess.CalledProcessError):c.step()
   self.assertEqual(c.state(),old);c.api.assert_not_called()
 def test_schema_change_is_refused_before_build_or_cutover(self):
  import json,pathlib,tempfile
  from unittest.mock import patch,Mock
  from updater import Controller
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp);repo=root/'repo';repo.mkdir();(repo/'package.json').write_text(json.dumps({'version':'1.3.0','fuelDashSchemaVersion':2}))
   c=Controller.__new__(Controller);c.repo=repo;c.config={};c.state_path=root/'deployed.json';c.save({'revision':'a'*40,'schema':1});c.api=Mock()
   def external(args,**kwargs):
    if args[:3]==['git','rev-parse','origin/main']:return 'b'*40
    if args[0]=='docker':raise AssertionError('Must not touch Docker for incompatible schema')
    return ''
   with patch('updater.run',side_effect=external):
    with self.assertRaisesRegex(RuntimeError,'Schema-changing'):c.step()
   c.api.assert_not_called()
