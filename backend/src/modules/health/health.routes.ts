import { Router } from 'express'
import { getDatabaseHealthController } from './health.controller.js'

const router = Router()

// Cheap check for the host's health probe; /db also touches the database.
router.get('/', (_req, res) => res.json({ success: true }))
router.get('/db', getDatabaseHealthController)

export default router