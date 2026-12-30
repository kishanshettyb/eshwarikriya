import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { CalendarDays, MonitorPlay } from 'lucide-react'
import Image from 'next/image'
import React from 'react'
import type { Metadata } from "next";
import RegistrationDialog from '@/components/registration-dialog'

export const metadata: Metadata = {
  title: "Eshwari Kriya | Transform Your Life",
  description:
    "Discover Eshwari Kriya, a unique yogic technique for holistic health, happiness, inner peace and personal transformation.",

  openGraph: {
    title: "Eshwari Kriya | Transform Your Life",
    description:
      "Experience a unique yogic technique for a holistic lifestyle.",
    url: "https://eshwarisadhana.org/",
    siteName: "Eshwari Kriya",
    images: [
      {
        url: "/online.jpeg",
        width: 1200,
        height: 630,
        alt: "Eshwari Kriya",
      },
    ],
    type: "website",
  },
};
function HomePage() {
  return (
    <section className='pt-10 pb-20'>
      <div className='container relative px-4 mx-auto'>
        <Image src="/logo.png" className='w-20 h-20 object-contain mx-auto mb-5' width={1000} height={1000} alt='Eshwari kriya' />

        <div className='flex justify-center items-center'>
          <div className='w-full lg:w-1/2'>
            <div className='border rounded-2xl'>
              <Image src="/online.jpeg" className='w-full h-auto object-cover rounded-2xl' width={1000} height={1000} alt='Eshwari kriya' />
              <div className='p-4'>
                <h2 className='text-2xl lg:text-3xl font-semibold text-red-950'>Eshwari Kriya - Online</h2>
                <p className='text-sm py-2 text-slate-900'> Discover a holistic lifestyle through Eshwari Kriya, focusing on health, wealth, happiness, inner peace, success and fulfilment through a unique yogic experience.</p>
                <Separator className='mt-2 mb-5' />
                <div className="flex flex-col lg:flex-row gap-x-5 gap-y-2 text-red-700">
                  <span className="flex items-center gap-2">
                    <CalendarDays size={18} />
                    Date: 8th–10th January 2027
                  </span>
                  <span className="flex items-center gap-2">
                    <MonitorPlay size={18} />
                    Mode: Online
                  </span>
                </div>
              </div>
              <div className='lg:hidden p-2'>
                <RegistrationDialog eventType="online">
                  <Button className=' w-full  font-semibold rounded-2xl text-lg py-6'>Register Now</Button>
                </RegistrationDialog>
              </div>
            </div>
          </div>
          <div className='hidden lg:flex fixed  container bottom-0 w-full justify-center p-4'>
            <div className='w-1/2'>
              <RegistrationDialog eventType="online">
                <Button className='w-full mt-5 font-semibold rounded-2xl text-lg py-6'>Register Now</Button>
              </RegistrationDialog>
            </div>
          </div>
        </div>
      </div>

    </section>
  )
}

export default HomePage