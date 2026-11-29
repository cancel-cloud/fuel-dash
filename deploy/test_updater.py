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
