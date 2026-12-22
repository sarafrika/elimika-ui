import { PublicTopNav } from '@/components/PublicTopNav';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { auth } from '@/services/auth';
import { ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export default async function GuestCartPage() {
    const session = await auth();
    if (session?.user) redirect('/dashboard/cart');

    return (
        <div className='bg-background text-foreground min-h-screen'>
            <PublicTopNav />
            <main className='mx-auto flex w-full max-w-7xl flex-1 items-center justify-center px-6 py-16'>
                <EmptyState
                    icon={ShoppingCart}
                    title='Your cart is empty'
                    description='Browse our courses and add something to get started.'
                    action={
                        <Button asChild>
                            <Link href='/courses'>Explore courses</Link>
                        </Button>
                    }
                />
            </main>
        </div>
    );
}
