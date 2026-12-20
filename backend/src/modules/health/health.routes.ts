import { Router } from 'express'
import { getDatabaseHealthController } from './health.controller.js'

const router = Router()

router.get('/db', getDatabaseHealthController)

export default router